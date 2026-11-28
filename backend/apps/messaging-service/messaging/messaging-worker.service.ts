import { Inject, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { runsBackgroundWork } from '../../../libs/common/app-role';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { webAppUrl } from '../../../libs/mail/digest.service';
import { EmailOutboxService } from '../../../libs/mail/email-outbox.service';
import { EXPIRED_TEXT, REQUEST_EXPIRY_BATCH, REQUEST_EXPIRY_DAYS, REQUEST_EXPIRY_SWEEP_MS } from './messaging.constants';
import { MessagingAttachmentScanService } from './messaging-attachment-scan.service';
import { MessagingService } from './messaging.service';

/** Email alerts go out for unread messages older than this, at most once a day per person. */
export const ALERT_DELAY_MINUTES = 15;
export const ALERT_SWEEP_MS = 15 * 60 * 1000;
export const ALERT_BATCH = 200;
const CHAT_SCAN_INTERVAL_MS = 2_000;
const CHAT_PURGE_INTERVAL_MS = 6 * 60 * 60_000;

/**
 * Messaging's background work, only in the worker role (APP_ROLE, libs/common/app-role.ts):
 *
 *   - Requests nobody answered for 14 days close themselves ("No reply this
 *     time"), so the sender can move on (spec S1). Bounded batches on the
 *     partial index conversations_request_age.
 *   - Offline email alerts, ONLY for people who switched them on (off by
 *     default): "You have N unread messages", never the message text, at most
 *     once a day, queued through the email outbox (no third-party call here).
 */
@Injectable()
export class MessagingWorkerService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(MessagingWorkerService.name);
  private timers: NodeJS.Timeout[] = [];

  constructor(
    private readonly prisma: PrismaService,
    private readonly messaging: MessagingService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    private readonly config: ConfigService,
    @Optional() private readonly outbox?: EmailOutboxService,
    @Optional() private readonly attachmentScans?: MessagingAttachmentScanService,
  ) {}

  onApplicationBootstrap(): void {
    if (!runsBackgroundWork() || process.env.NODE_ENV === 'test') return;
    const expire = setInterval(() => void this.safely('expiry', () => this.expireRequests()), REQUEST_EXPIRY_SWEEP_MS);
    const alerts = setInterval(() => void this.safely('alerts', () => this.sendAlerts()), ALERT_SWEEP_MS);
    expire.unref();
    alerts.unref();
    this.timers.push(expire, alerts);
    if (this.attachmentScans && process.env.ATTACHMENT_SCAN_WORKER !== 'off') {
      const scan = setInterval(() => void this.safely('attachment_scan', async () => (await this.attachmentScans!.scanDue()).size), CHAT_SCAN_INTERVAL_MS);
      const purge = setInterval(() => void this.safely('attachment_purge', () => this.attachmentScans!.purgeExpired()), CHAT_PURGE_INTERVAL_MS);
      scan.unref();
      purge.unref();
      this.timers.push(scan, purge);
    }
  }

  onModuleDestroy(): void {
    for (const t of this.timers) clearInterval(t);
  }

  private async safely(name: string, job: () => Promise<number>) {
    try {
      const n = await job();
      if (n) this.logger.log(`messaging.${name}: ${n}`);
    } catch (error) {
      this.logger.warn(`messaging.${name}.failed reason=${(error as Error).message.slice(0, 120)}`);
    }
  }

  /** Closes up to one batch of requests older than 14 days. Returns how many. */
  async expireRequests(now: Date = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - REQUEST_EXPIRY_DAYS * 24 * 60 * 60 * 1000);
    const due = await this.prisma.conversation.findMany({
      where: { state: 'request', createdAt: { lt: cutoff } },
      orderBy: { createdAt: 'asc' },
      take: REQUEST_EXPIRY_BATCH,
      select: { id: true, initiatorId: true, userLowId: true, userHighId: true },
    });
    let closed = 0;
    for (const c of due) {
      // Only the first worker to flip the row writes the notice.
      const { count } = await this.prisma.conversation.updateMany({
        where: { id: c.id, state: 'request' },
        data: { state: 'expired', decidedAt: now },
      });
      if (count === 0) continue;
      const recipientId = c.initiatorId === c.userLowId ? c.userHighId : c.userLowId;
      await this.messaging.notice(recipientId, c.initiatorId, c.id, EXPIRED_TEXT);
      // The unanswered request leaves the recipient's list.
      await this.prisma.conversationParticipant.updateMany({
        where: { conversationId: c.id, userId: recipientId },
        data: { hidden: true, unreadCount: 0 },
      });
      await this.messaging.refreshUnread(recipientId);
      closed += 1;
    }
    return closed;
  }

  /** Queues at most one "unread messages" email per opted-in person per day. */
  async sendAlerts(now: Date = new Date()): Promise<number> {
    if (!this.outbox) return 0;
    const optedIn = await this.prisma.messagingSettings.findMany({
      where: { emailAlerts: true },
      select: { userId: true },
      take: ALERT_BATCH,
    });
    const day = now.toISOString().slice(0, 10);
    const quietSince = new Date(now.getTime() - ALERT_DELAY_MINUTES * 60 * 1000);
    let queued = 0;
    for (const { userId } of optedIn) {
      // Online right now (presence on): no email.
      if ((await this.redis.exists(`presence:${userId}`).catch(() => 0)) === 1) continue;
      const pending = await this.prisma.conversationParticipant.aggregate({
        where: { userId, hidden: false, unreadCount: { gt: 0 }, lastMessageAt: { lt: quietSince } },
        _sum: { unreadCount: true },
      });
      const unread = pending._sum.unreadCount ?? 0;
      if (unread === 0) continue;
      const appUrl = webAppUrl(this.config);
      const subject = `You have ${unread} unread message${unread === 1 ? '' : 's'} on i2HUB`;
      const text = `${subject}.\n\nRead them: ${appUrl}/messages\n\nYou get this because you turned on message email alerts. Turn them off in Messages > Settings.`;
      try {
        const id = await this.outbox.enqueue({
          userId,
          kind: 'digest',
          subject,
          text,
          html: `<p>${subject}.</p><p><a href="${appUrl}/messages">Read them on i2HUB</a></p><p style="color:#64748b;font-size:12px">You get this because you turned on message email alerts. Turn them off in Messages &gt; Settings.</p>`,
          // One a day: the outbox refuses a second row with the same key.
          dedupeKey: `chat-alert:${userId}:${day}`,
        });
        // null = already queued today (dedupe).
        if (id) queued += 1;
      } catch {
        // The outbox is busy: next pass.
      }
    }
    return queued;
  }
}
