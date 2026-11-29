import { Injectable, Logger } from '@nestjs/common';

import { Prisma } from '../database/generated/prisma/client';
import { PrismaService } from '../database/postgres/prisma.service';
import { MailNotConfiguredError, MailService } from './mail.service';

/** An email is tried this many times (with growing waits) before it is given up. */
export const MAX_ATTEMPTS = 5;
/** How long a worker holds an email it picked up; if it dies, another worker retries after this. */
export const LEASE_MINUTES = 10;
export const DRAIN_BATCH = 50;
/** Sent and given-up emails are deleted after this long (their text names the person's notifications). */
export const OUTBOX_RETENTION_DAYS = 30;

type Db = Pick<Prisma.TransactionClient, 'emailOutbox'>;

interface Claimed {
  id: string;
  user_id: string;
  subject: string;
  html: string;
  text: string;
  attempts: number;
}

/**
 * The queue of emails (see the email_outbox migration). Writers call enqueue();
 * a worker calls drain(). Several workers may run at once: each row is claimed
 * with FOR UPDATE SKIP LOCKED and leased, so an email goes out once, and one
 * that a dead worker held is retried after the lease.
 */
@Injectable()
export class EmailOutboxService {
  private readonly logger = new Logger(EmailOutboxService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
  ) {}

  /** Queues an email. Returns its id, or null when the same dedupe key was already queued. */
  async enqueue(
    input: { userId: string; kind: 'digest' | 'critical' | 'wallet'; subject: string; html: string; text: string; dedupeKey: string },
    db: Db = this.prisma,
  ): Promise<string | null> {
    try {
      const row = await db.emailOutbox.create({
        data: { ...input, subject: input.subject.slice(0, 200), dedupeKey: input.dedupeKey.slice(0, 120) },
        select: { id: true },
      });
      return row.id;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return null;
      throw error;
    }
  }

  /** Sends what is due. Returns how many went out. */
  async drain(limit = DRAIN_BATCH): Promise<number> {
    if (!this.mail.isConfigured()) return 0;
    const claimed = await this.prisma.$queryRaw<Claimed[]>(Prisma.sql`
      UPDATE email_outbox
         SET attempts = attempts + 1,
             next_attempt_at = now() + make_interval(mins => ${LEASE_MINUTES})
       WHERE id IN (
         SELECT id FROM email_outbox
          WHERE status = 'pending' AND next_attempt_at <= now()
          ORDER BY next_attempt_at
          LIMIT ${limit}
          FOR UPDATE SKIP LOCKED)
      RETURNING id, user_id, subject, html, text, attempts`);

    let sent = 0;
    for (const row of claimed) {
      const user = await this.prisma.user.findFirst({
        where: { id: row.user_id, deletedAt: null, accountState: 'active' },
        select: { email: true },
      });
      if (!user) {
        await this.finish(row.id, 'failed'); // the person is gone: nothing to send
        await this.releaseMatches(row.id);
        continue;
      }
      try {
        await this.mail.send({ to: user.email, subject: row.subject, html: row.html, text: row.text });
        await this.finish(row.id, 'sent');
        // Only now are the matches in this email marked as emailed.
        await this.prisma.alertMatch.updateMany({ where: { outboxId: row.id }, data: { emailedAt: new Date() } });
        sent += 1;
      } catch (error) {
        if (error instanceof MailNotConfiguredError) {
          await this.release(row.id);
          break;
        }
        const give = row.attempts >= MAX_ATTEMPTS;
        await this.retryOrFail(row.id, row.attempts, give);
        if (give) await this.releaseMatches(row.id);
        this.logger.warn(`email.send.failed id=${row.id} attempt=${row.attempts}${give ? ' (given up)' : ''}`);
      }
    }
    return sent;
  }

  /** Deletes sent and given-up emails past the retention window. */
  async purge(now: Date = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - OUTBOX_RETENTION_DAYS * 86_400_000);
    const { count } = await this.prisma.emailOutbox.deleteMany({
      where: { status: { in: ['sent', 'failed'] }, createdAt: { lt: cutoff } },
    });
    return count;
  }

  /** An email that will never be sent gives its matches back: they are owed again (until they expire from the digest). */
  private releaseMatches(outboxId: string) {
    return this.prisma.alertMatch.updateMany({ where: { outboxId, emailedAt: null }, data: { outboxId: null } });
  }

  // updateMany, not update: a claimed email can be deleted before its status is
  // written (an account erased mid-send, a purge). One missing row must not
  // stop the rest of the drain.
  private finish(id: string, status: 'sent' | 'failed') {
    return this.prisma.emailOutbox.updateMany({ where: { id }, data: { status, sentAt: status === 'sent' ? new Date() : null } });
  }

  private release(id: string) {
    return this.prisma.emailOutbox.updateMany({ where: { id }, data: { attempts: { decrement: 1 }, nextAttemptAt: new Date() } });
  }

  private retryOrFail(id: string, attempts: number, give: boolean) {
    // 5, 20, 45 ... minutes
    const wait = attempts * attempts * 5 * 60_000;
    return this.prisma.emailOutbox.updateMany({
      where: { id },
      data: give ? { status: 'failed' } : { nextAttemptAt: new Date(Date.now() + wait) },
    });
  }
}
