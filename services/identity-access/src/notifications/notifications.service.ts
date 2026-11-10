import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '../generated/prisma/client';
import { AuditService } from '../audit/audit.service';
import { decodeCursor, encodeCursor } from '../common/keyset-cursor';
import { renderCriticalEmail, type CriticalKind } from '../mail/email-templates';
import { EmailOutboxService } from '../mail/email-outbox.service';
import { webAppUrl } from '../mail/digest.service';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationCacheService } from './notification-cache.service';
import { CRITICAL_PATH, CRITICAL_TYPES, NotificationType, PREFERENCE_FOR_TYPE, type PreferenceKey, type WalletKind } from './notification-types';
import { NotificationsGateway } from './notifications.gateway';
import { ListNotificationsDto } from './dto/list-notifications.dto';
import { UpdateNotificationPreferencesDto } from './dto/preferences.dto';

/** The person behind a notification, as the bell shows it. */
const ACTOR_SELECT = { id: true, fullName: true, username: true, avatarUrl: true } as const;

/** Which email design each critical notification uses. */
const CRITICAL_EMAIL_KIND: Record<string, CriticalKind> = {
  [NotificationType.VERIFICATION_APPROVED]: 'verification-approved',
  [NotificationType.VERIFICATION_REJECTED]: 'verification-rejected',
  [NotificationType.SECURITY_ALERT]: 'security-alert',
};

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: NotificationCacheService,
    private readonly gateway: NotificationsGateway,
    private readonly audit: AuditService,
    @Optional() private readonly outbox?: EmailOutboxService,
    @Optional() private readonly config?: ConfigService,
  ) { }

  private async getOrCreatePreferences(userId: string) {
    // A read first: almost every call is for someone who already has a row, and
    // a write per notification would be wasted work at scale.
    const existing = await this.prisma.notificationPreference.findUnique({ where: { userId } });
    if (existing) return existing;
    return this.prisma.notificationPreference.upsert({
      where: { userId },
      create: { userId },
      update: {},
    });
  }

  /** Critical events always arrive; the rest follow the bell switch and their category switch. */
  private allowed(type: string, preferences: Record<PreferenceKey | 'inApp', boolean>): boolean {
    if (CRITICAL_TYPES.has(type)) return true;
    if (!preferences.inApp) return false;
    const key = (PREFERENCE_FOR_TYPE as Record<string, PreferenceKey | undefined>)[type];
    return key ? preferences[key] : true;
  }

  eventIdFor(...parts: string[]): string {
    const digest = createHash('sha256').update(parts.join(':')).digest();
    const versioned = Buffer.from(digest.subarray(0, 16));
    versioned[6] = (versioned[6] & 0x0f) | 0x40;
    versioned[8] = (versioned[8] & 0x3f) | 0x80;
    const hex = versioned.toString('hex');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  async write(input: {
    userId: string;
    type: string;
    title: string;
    body?: string;
    actorId?: string;
    entityType?: string;
    entityId?: string;
    eventId: string;
    /** Extra, small facts the card shows (an alert match: post title, author, excerpt, date, alert name). */
    data?: Prisma.InputJsonValue;
  }) {
    const preferences = await this.getOrCreatePreferences(input.userId);
    if (!this.allowed(input.type, preferences)) return null;

    let notification;
    try {
      notification = await this.prisma.notification.create({
        data: {
          userId: input.userId,
          type: input.type,
          title: input.title,
          body: input.body,
          actorId: input.actorId,
          entityType: input.entityType,
          entityId: input.entityId,
          eventId: input.eventId,
          ...(input.data !== undefined ? { data: input.data } : {}),
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        return null;
      }
      throw error;
    }

    // One small lookup so the live push can say "Asha commented...", not just "New comment".
    const actor = input.actorId
      ? await this.prisma.user.findUnique({ where: { id: input.actorId }, select: ACTOR_SELECT })
      : null;
    const rich = { ...notification, actor };

    // A decision the person must not miss also goes by email, at once (queued; a worker sends it).
    if (CRITICAL_TYPES.has(input.type)) await this.queueCriticalEmail(notification);

    const count = await this.cache.adjustUnread(input.userId, 1);
    await this.cache.setLatest(input.userId, rich);
    this.gateway.emitToUser(input.userId, {
      count,
      latest: rich,
    });

    return notification;
  }

  /**
   * Bulk-writes notifications in batches with conflict-skipping (ON CONFLICT (event_id) DO NOTHING).
   * Used for fan-out (e.g. org post fan-out to followers) where one-at-a-time row inserts are too slow.
   * Filters out recipients who turned off inApp or the specific category preference.
   * If any critical types (verification approved/rejected, security alert) are passed, sends them through write()
   * so their critical emails are queued.
   * Updates unread count, setLatest, and live socket emission for all recipients 50 people at a time,
   * catching and logging Redis/socket errors so they don't fail the already-saved batch.
   * Returns how many notifications were newly written.
   */
  async writeMany(
    inputs: Array<{
      userId: string;
      type: string;
      title: string;
      body?: string;
      actorId?: string;
      entityType?: string;
      entityId?: string;
      eventId: string;
      data?: Prisma.InputJsonValue;
    }>,
  ): Promise<number> {
    if (inputs.length === 0) return 0;

    // Route critical types through write() so immediate emails are queued.
    const critical = inputs.filter((i) => CRITICAL_TYPES.has(i.type));
    const nonCritical = inputs.filter((i) => !CRITICAL_TYPES.has(i.type));

    let written = 0;
    for (const c of critical) {
      const res = await this.write(c);
      if (res) written += 1;
    }

    if (nonCritical.length === 0) return written;

    const userIds = [...new Set(nonCritical.map((i) => i.userId))];
    const prefs = await this.prisma.notificationPreference.findMany({
      where: { userId: { in: userIds } },
    });
    const prefMap = new Map<string, Record<PreferenceKey | 'inApp', boolean>>(
      prefs.map((p) => [p.userId, p as Record<PreferenceKey | 'inApp', boolean>]),
    );

    const eligible = nonCritical.filter((input) => {
      const p = prefMap.get(input.userId);
      // If no preferences row yet, default is all inApp on.
      if (!p) return true;
      return this.allowed(input.type, p);
    });

    if (eligible.length === 0) return written;

    const inserted = await this.prisma.notification.createManyAndReturn({
      data: eligible.map((e) => ({
        userId: e.userId,
        type: e.type,
        title: e.title,
        body: e.body,
        actorId: e.actorId,
        entityType: e.entityType,
        entityId: e.entityId,
        eventId: e.eventId,
        ...(e.data !== undefined ? { data: e.data } : {}),
      })),
      skipDuplicates: true,
    });

    written += inserted.length;

    if (inserted.length === 0) return written;

    // Group inserted notifications by userId
    const byUser = new Map<string, typeof inserted>();
    for (const row of inserted) {
      const list = byUser.get(row.userId) ?? [];
      list.push(row);
      byUser.set(row.userId, list);
    }

    // Process cache updates and websocket emissions 50 users at a time
    const userGroups = [...byUser.entries()];
    for (let i = 0; i < userGroups.length; i += 50) {
      const chunk = userGroups.slice(i, i + 50);
      await Promise.all(
        chunk.map(async ([userId, rows]) => {
          try {
            // Sort by createdAt descending to pick the newest row
            const sorted = rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
            const newest = sorted[0]!;
            const count = await this.cache.adjustUnread(userId, rows.length);
            await this.cache.setLatest(userId, newest);
            this.gateway.emitToUser(userId, {
              count,
              latest: newest,
            });
          } catch (error) {
            this.logger.warn(`notification.writeMany.cache-notify.failed user=${userId} ${error instanceof Error ? error.message : 'unknown'}`);
          }
        }),
      );
    }

    return written;
  }

  /**
   * A wallet event: credits added ('topup') or spent ('spend'). It appears in the notification
   * centre if the person's wallet switch is on, and is emailed only if THAT kind's own email
   * switch is on. The two emails are independent of each other and of the in-app switch.
   */
  async notifyWallet(input: {
    userId: string;
    kind: WalletKind;
    amount: number;
    title: string;
    body?: string;
    actorId?: string;
    entityType?: string;
    entityId?: string;
    eventId: string;
  }): Promise<void> {
    const { kind, amount, ...rest } = input;
    await this.write({ ...rest, type: NotificationType.WALLET_CHANGE, data: { kind, amount } });
    if (!this.outbox || !this.config) return;
    try {
      const preferences = await this.getOrCreatePreferences(input.userId);
      if (!(kind === 'topup' ? preferences.emailWalletTopup : preferences.emailWalletSpend)) return;
      const user = await this.prisma.user.findUnique({ where: { id: input.userId }, select: { firstName: true } });
      if (!user) return;
      const email = renderCriticalEmail({
        firstName: user.firstName,
        title: input.title,
        body: input.body ?? null,
        url: `${webAppUrl(this.config)}/wallet`,
        kind: 'wallet-activity',
      });
      await this.outbox.enqueue({ userId: input.userId, kind: 'wallet', dedupeKey: `wallet:${input.eventId}`, ...email });
    } catch (error) {
      this.logger.warn(`notification.wallet-email.failed kind=${kind} ${error instanceof Error ? error.message : 'unknown'}`);
    }
  }

  /** Whether each person (of these) shows alert matches in the notification centre: the master switch and the alerts switch. People with no saved choice are on. */
  async bellOn(userIds: string[]): Promise<Map<string, boolean>> {
    if (userIds.length === 0) return new Map();
    const rows = await this.prisma.notificationPreference.findMany({ where: { userId: { in: userIds } }, select: { userId: true, inApp: true, inAppAlerts: true } });
    const off = new Set(rows.filter((r) => !r.inApp || !r.inAppAlerts).map((r) => r.userId));
    return new Map(userIds.map((id) => [id, !off.has(id)]));
  }

  /** Queues the immediate email for a critical notification. A failure here never loses the notification. */
  private async queueCriticalEmail(notification: { id: string; userId: string; type: string; title: string; body: string | null }) {
    if (!this.outbox || !this.config) return;
    try {
      const user = await this.prisma.user.findUnique({ where: { id: notification.userId }, select: { firstName: true } });
      if (!user) return;
      const email = renderCriticalEmail({
        firstName: user.firstName,
        title: notification.title,
        body: notification.body,
        url: `${webAppUrl(this.config)}${CRITICAL_PATH[notification.type] ?? '/notifications'}`,
        kind: CRITICAL_EMAIL_KIND[notification.type] ?? 'security-alert',
      });
      await this.outbox.enqueue({ userId: notification.userId, kind: 'critical', dedupeKey: `critical:${notification.id}`, ...email });
    } catch (error) {
      this.logger.warn(`notification.critical-email.failed id=${notification.id} ${error instanceof Error ? error.message : 'unknown'}`);
    }
  }

  /** Switches the daily digest off from the link in an email, with no sign-in. True when the token was ours. */
  async unsubscribeDigest(userId: string): Promise<void> {
    const before = await this.preferences(userId);
    await this.prisma.notificationPreference.upsert({ where: { userId }, create: { userId, emailDigest: false }, update: { emailDigest: false } });
    await this.audit.logAction({
      actorId: userId,
      actorType: 'user',
      action: 'notification_pref_change',
      entityType: 'notification_preferences',
      entityId: userId,
      oldValue: before,
      newValue: { ...before, emailDigest: false, source: 'unsubscribe_link' },
    });
  }

  async list(userId: string, query: ListNotificationsDto) {
    let unread: boolean | undefined;

    if (query.unread === 'true') unread = true;
    if (query.unread === 'false') unread = false;
    if (query.unread !== undefined && unread === undefined) {
      throw new BadRequestException('unread must be "true" or "false"');
    }

    const limit = Math.min(Math.max(Number(query.limit || 20) || 20, 1), 100);
    const after = query.cursor ? decodeCursor(query.cursor) : null;

    // Keyset paging: "older than the last row seen". No OFFSET and no COUNT, so
    // page 1 and page 10,000 cost the same.
    const rows = await this.prisma.notification.findMany({
      where: {
        userId,
        deletedAt: null,
        ...(unread !== undefined ? { isRead: !unread } : {}),
        ...(after
          ? { OR: [{ createdAt: { lt: after.at } }, { createdAt: after.at, id: { lt: after.id } }] }
          : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      // The actor rides along in the same query (a join on the primary key).
      include: { actor: { select: ACTOR_SELECT } },
    });
    const items = rows.slice(0, limit);
    const last = items[items.length - 1];

    return {
      items,
      nextCursor: rows.length > limit && last ? encodeCursor(last.createdAt, last.id) : null,
      limit,
      // Opening the bell is a deliberate act, so it re-checks the real count.
      unreadCount: await this.cache.refreshUnreadCount(userId),
    };
  }

  async unreadCount(userId: string) {
    return { count: await this.cache.getUnreadCount(userId) };
  }

  async markRead(userId: string, id: string) {
    const notification = await this.prisma.notification.findUnique({
      where: { id },
    });

    if (!notification || notification.deletedAt) {
      throw new NotFoundException('Notification not found');
    }

    if (notification.userId !== userId) {
      throw new ForbiddenException('Not your notification');
    }

    await this.prisma.notification.updateMany({
      where: { id, userId, isRead: false },
      data: { isRead: true },
    });
    const updated = { ...notification, isRead: true };
    // Reading is a deliberate act, so the badge is recounted from the database:
    // it can never drift, and a repeated click changes nothing.
    const count = await this.cache.refreshUnreadCount(userId);
    this.gateway.emitToUser(userId, { count, latest: updated });
    return updated;
  }

  async markAllRead(userId: string) {
    const { count: marked } = await this.prisma.notification.updateMany({
      where: {
        userId,
        isRead: false,
        deletedAt: null,
      },
      data: { isRead: true },
    });
    await this.audit.logAction({
      actorId: userId,
      actorType: 'user',
      action: 'notification_mark_all_read',
      entityType: 'notification',
      newValue: { marked },
    });

    const count = await this.cache.refreshUnreadCount(userId);
    this.gateway.emitToUser(userId, { count, latest: null });
    return { count };
  }

  async preferences(userId: string) {
    const preference = await this.getOrCreatePreferences(userId);
    return {
      inApp: preference.inApp,
      emailDigest: preference.emailDigest,
      customJobs: preference.customJobs,
      customCity: preference.customCity,
      customCollege: preference.customCollege,
      inAppAlerts: preference.inAppAlerts,
      emailWalletTopup: preference.emailWalletTopup,
      emailWalletSpend: preference.emailWalletSpend,
      // Account & Security cannot be switched off. Shown to the screen so it can lock them.
      accountSecurityInApp: true,
      accountSecurityEmail: true,
      inAppLikes: preference.inAppLikes,
      inAppComments: preference.inAppComments,
      inAppConnections: preference.inAppConnections,
      inAppFollowing: preference.inAppFollowing,
      inAppWallet: preference.inAppWallet,
      digestHour: preference.digestHour,
    };
  }

  async updatePreferences(
    userId: string,
    dto: UpdateNotificationPreferencesDto,
  ) {
    const before = await this.preferences(userId);
    // The Account & Security fields are validated (they can only be true) and are not stored.
    const { accountSecurityInApp: _inApp, accountSecurityEmail: _email, ...columns } = dto;
    void _inApp;
    void _email;
    await this.getOrCreatePreferences(userId);
    await this.prisma.notificationPreference.update({
      where: { userId },
      data: columns,
    });
    const after = await this.preferences(userId);
    await this.audit.logAction({
      actorId: userId,
      actorType: 'user',
      action: 'notification_pref_change',
      entityType: 'notification_preferences',
      entityId: userId,
      oldValue: before,
      newValue: after,
    });
    return after;
  }
}
