import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { Prisma } from '../database/generated/prisma/client';
import { PrismaService } from '../database/postgres/prisma.service';
import { renderDigestEmail, signUnsubscribeToken } from './email-templates';
import { EmailOutboxService } from './email-outbox.service';

/**
 * A digest lists at most 10 matches, the most recent first. Matches it could not fit stay unsent
 * and are offered again the next day, for three days; older ones remain on the history page only.
 */
export const DIGEST_WINDOW_HOURS = 72;
export const DIGEST_MAX_ITEMS = 10;
/** People looked at per query, in id order. */
const PAGE = 200;
/** A digest missed at its hour (a restart) is still sent this many hours later, never earlier. */
export const DIGEST_CATCH_UP_HOURS = 2;

/** The India date and hour for an instant (the digest hour is in Indian Standard Time, UTC+5:30). */
export function indiaClock(now: Date): { date: string; hour: number } {
  const ist = new Date(now.getTime() + (5 * 60 + 30) * 60_000);
  return { date: ist.toISOString().slice(0, 10), hour: ist.getUTCHours() };
}

export function webAppUrl(config: ConfigService): string {
  const first = config.get<string>('CORS_ORIGINS')?.split(',')[0]?.trim();
  return (config.get<string>('WEB_APP_URL')?.trim() || first || 'http://localhost:3000').replace(/\/+$/, '');
}

/**
 * The daily digest. Once an hour-slot comes round, each person who switched the
 * digest on (and chose that hour) gets one email listing the alerts they asked to
 * receive by email since the last one. A person is claimed for the day with one
 * UPDATE inside the same transaction that queues the email, so two workers, or a
 * restart, can never send a person two digests, and a crash sends none half-done.
 * The email itself is sent later by the outbox worker.
 */
@Injectable()
export class DigestService {
  private readonly logger = new Logger(DigestService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: EmailOutboxService,
    private readonly config: ConfigService,
  ) {}

  /** Queues the digests due at this moment. Returns how many were queued. */
  async run(now: Date = new Date()): Promise<number> {
    const { date, hour } = indiaClock(now);
    let queued = 0;
    for (let slot = Math.max(0, hour - DIGEST_CATCH_UP_HOURS); slot <= hour; slot += 1) {
      let after = '00000000-0000-0000-0000-000000000000';
      for (;;) {
        const due = await this.prisma.$queryRaw<{ user_id: string }[]>(Prisma.sql`
          SELECT user_id FROM notification_preferences
           WHERE email_digest AND digest_hour = ${slot}
             AND (last_digest_on IS NULL OR last_digest_on < ${date}::date)
             AND user_id > ${after}::uuid
           ORDER BY user_id LIMIT ${PAGE}`);
        for (const row of due) {
          try {
            if (await this.digestFor(row.user_id, date, now)) queued += 1;
          } catch (error) {
            this.logger.warn(`digest.failed user=${row.user_id} ${error instanceof Error ? error.message : 'unknown'}`);
          }
        }
        if (due.length < PAGE) break;
        after = due[due.length - 1]!.user_id;
      }
    }
    if (queued > 0) this.logger.log(`digest.queued count=${queued}`);
    return queued;
  }

  /** One person's digest. True when an email was queued. */
  async digestFor(userId: string, date: string, now: Date): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      // Claim the day. Zero rows: someone else has, or the switch was turned off a moment ago.
      const claimed = await tx.$executeRaw`
        UPDATE notification_preferences SET last_digest_on = ${date}::date
         WHERE user_id = ${userId}::uuid AND email_digest
           AND (last_digest_on IS NULL OR last_digest_on < ${date}::date)`;
      if (claimed === 0) return false;

      const since = new Date(now.getTime() - DIGEST_WINDOW_HOURS * 3_600_000);
      const user = await tx.user.findFirst({ where: { id: userId, deletedAt: null, accountState: 'active' }, select: { firstName: true } });
      if (!user) return false;

      // What is still owed: matches of alerts that are on and set to email, whose post is still up.
      const owed = Prisma.sql`
        FROM alert_matches m
        JOIN notification_rules r ON r.id = m.rule_id AND r.email AND r.enabled
        JOIN posts p ON p.id = m.post_id AND p.status = 'published' AND p.deleted_at IS NULL
       WHERE m.user_id = ${userId}::uuid AND m.emailed_at IS NULL AND m.outbox_id IS NULL AND m.matched_at >= ${since}`;
      const items = await tx.$queryRaw<{ id: string; post_id: string; title: string | null; body: string | null; alert_name: string }[]>(Prisma.sql`
        SELECT m.id, p.id AS post_id, p.title, left(p.body, 140) AS body, r.name AS alert_name ${owed}
         ORDER BY m.matched_at DESC, m.id DESC LIMIT ${DIGEST_MAX_ITEMS}`);
      if (items.length === 0) return false;
      const [{ total }] = await tx.$queryRaw<{ total: bigint }[]>(Prisma.sql`SELECT count(*) AS total ${owed}`);

      const appUrl = webAppUrl(this.config);
      const secret = this.config.get<string>('JWT_SECRET', '');
      const email = renderDigestEmail({
        firstName: user.firstName,
        appUrl,
        historyUrl: `${appUrl}/notifications?alerts=1`,
        total: Number(total),
        unsubscribeUrl: `${appUrl}/unsubscribe?token=${encodeURIComponent(signUnsubscribeToken(userId, secret))}`,
        items: items.map((item) => ({
          title: item.title ?? 'New post',
          alertName: item.alert_name,
          excerpt: item.body?.replace(/\s+/g, ' ').trim() || null,
          url: `${appUrl}/post/${item.post_id}`,
        })),
      });
      const outboxId = await this.outbox.enqueue({ userId, kind: 'digest', dedupeKey: `digest:${userId}:${date}`, ...email }, tx);
      if (!outboxId) return false; // today's digest is already queued
      // The matches in THIS email are held for it, so they are not offered again while it is on its way.
      // They are marked emailed only when it has really been sent (see EmailOutboxService). The rest stay owed.
      await tx.alertMatch.updateMany({ where: { id: { in: items.map((i) => i.id) } }, data: { outboxId } });
      return true;
    });
  }
}
