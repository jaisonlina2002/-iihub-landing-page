import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Client, type Notification } from 'pg';

import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { NotificationsGateway } from './notifications.gateway';

/** The channel the account_stats trigger NOTIFYs on (account_stats_notify migration). */
export const DASHBOARD_CHANNEL = 'account_stats_changed';
/** The socket event the dashboard listens for. */
export const DASHBOARD_EVENT = 'dashboard:changed';
/** Changes to one account inside this window become one push. */
export const DASHBOARD_COALESCE_MS = 1500;
/** How long an account's admin list is reused before it is looked up again. */
export const ADMIN_CACHE_MS = 60_000;
const RECONNECT_MIN_MS = 1_000;
const RECONNECT_MAX_MS = 30_000;

const PAYLOAD = /^(organization|institution):([0-9a-f-]{36})$/i;

/**
 * Live organisation dashboard. Postgres tells every API instance which
 * account's counters moved (a like, comment, reshare, follow or publish -
 * whichever code path caused it); each instance pushes `dashboard:changed` to
 * that account's admins on the sockets connected to it, and the dashboard
 * re-reads its figures. The push carries no figures, only which account, so a
 * socket can never learn more than its own dashboard API would tell it.
 *
 * Bursts are coalesced per account: the first change pushes at once, the rest
 * of a burst becomes one trailing push per DASHBOARD_COALESCE_MS window (a
 * viral post is not one push per like). The LISTEN connection reconnects
 * with backoff; while it is down the dashboard falls back to polling.
 */
@Injectable()
export class DashboardLiveService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DashboardLiveService.name);
  private client: Client | null = null;
  private stopped = false;
  private reconnectDelay = RECONNECT_MIN_MS;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private readonly pending = new Map<string, NodeJS.Timeout>();
  private readonly dirty = new Set<string>();
  private readonly admins = new Map<string, { userIds: string[]; at: number }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: NotificationsGateway,
  ) {}

  async onModuleInit(): Promise<void> {
    // Unit tests and tools without a database have nothing to listen to.
    if (!process.env.DATABASE_URL || process.env.DASHBOARD_LIVE === 'off') return;
    await this.connect();
  }

  async onModuleDestroy(): Promise<void> {
    this.stopped = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    for (const timer of this.pending.values()) clearTimeout(timer);
    this.pending.clear();
    this.dirty.clear();
    const client = this.client;
    this.client = null;
    if (client) await client.end().catch(() => undefined);
  }

  /**
   * Handles one NOTIFY payload. Public for tests.
   *
   * The first change pushes at once (the spec's ~1 s bell latency); further
   * changes inside the window are folded into one trailing push when it ends,
   * so a burst is at most two pushes per window, never one per like.
   */
  handle(payload: string | undefined): void {
    const match = PAYLOAD.exec(payload ?? '');
    if (!match) return;
    const accountType = match[1].toLowerCase() as 'organization' | 'institution';
    const accountId = match[2].toLowerCase();
    const key = `${accountType}:${accountId}`;

    if (this.pending.has(key)) {
      this.dirty.add(key);
      return;
    }
    void this.push(accountType, accountId);
    this.pending.set(key, setTimeout(() => this.closeWindow(key, accountType, accountId), DASHBOARD_COALESCE_MS));
  }

  private closeWindow(key: string, accountType: 'organization' | 'institution', accountId: string): void {
    this.pending.delete(key);
    if (this.dirty.delete(key)) {
      // More changed during the window: push once more and open a new window.
      void this.push(accountType, accountId);
      this.pending.set(key, setTimeout(() => this.closeWindow(key, accountType, accountId), DASHBOARD_COALESCE_MS));
    }
  }

  private async push(accountType: 'organization' | 'institution', accountId: string): Promise<void> {
    try {
      const userIds = await this.adminsOf(accountType, accountId);
      for (const userId of userIds) {
        this.gateway.emitLocalToUser(userId, DASHBOARD_EVENT, { accountType, accountId });
      }
    } catch (error) {
      this.logger.warn(`dashboard.live.push_failed reason=${(error as Error).message.slice(0, 80)}`);
    }
  }

  private async adminsOf(accountType: 'organization' | 'institution', accountId: string): Promise<string[]> {
    const key = `${accountType}:${accountId}`;
    const cached = this.admins.get(key);
    if (cached && Date.now() - cached.at < ADMIN_CACHE_MS) return cached.userIds;

    const rows =
      accountType === 'organization'
        ? await this.prisma.orgMember.findMany({
            where: { orgId: accountId, role: 'admin', status: 'active' },
            select: { userId: true },
            take: 10,
          })
        : await this.prisma.institutionMember.findMany({
            where: { institutionId: accountId, role: 'admin', status: 'active' },
            select: { userId: true },
            take: 10,
          });
    const userIds = rows.map((row) => row.userId);
    this.admins.set(key, { userIds, at: Date.now() });
    return userIds;
  }

  private async connect(): Promise<void> {
    if (this.stopped) return;
    const client = new Client({ connectionString: process.env.DATABASE_URL });
    client.on('notification', (msg: Notification) => {
      if (msg.channel === DASHBOARD_CHANNEL) this.handle(msg.payload);
    });
    client.on('error', (error) => {
      this.logger.warn(`dashboard.live.connection_error reason=${error.message.slice(0, 80)}`);
      this.scheduleReconnect(client);
    });
    client.on('end', () => this.scheduleReconnect(client));

    try {
      await client.connect();
      await client.query(`LISTEN ${DASHBOARD_CHANNEL}`);
      this.client = client;
      this.reconnectDelay = RECONNECT_MIN_MS;
    } catch (error) {
      this.logger.warn(`dashboard.live.listen_failed reason=${(error as Error).message.slice(0, 80)}`);
      this.scheduleReconnect(client);
    }
  }

  private scheduleReconnect(client: Client): void {
    if (this.stopped || this.reconnectTimer) return;
    if (this.client === client) this.client = null;
    client.removeAllListeners();
    void client.end().catch(() => undefined);
    const delay = this.reconnectDelay;
    this.reconnectDelay = Math.min(this.reconnectDelay * 2, RECONNECT_MAX_MS);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connect();
    }, delay);
  }
}
