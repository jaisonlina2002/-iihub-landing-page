/// <reference types="jest" />

import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { jest } from '@jest/globals';
import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';

import { AuditService } from '../audit/audit.service';
import { NotificationType } from '../../apps/notification-service/notifications/notification-types';
import { NotificationCacheService } from '../../apps/notification-service/notifications/notification-cache.service';
import { NotificationsGateway } from '../../apps/notification-service/notifications/notifications.gateway';
import { NotificationsService } from '../../apps/notification-service/notifications/notifications.service';
import { PrismaModule } from '../database/postgres/prisma.module';
import { PrismaService } from '../database/postgres/prisma.service';
import { DigestService, indiaClock } from './digest.service';
import { EmailOutboxService, MAX_ATTEMPTS } from './email-outbox.service';
import { renderDigestEmail, signUnsubscribeToken, verifyUnsubscribeToken } from './email-templates';
import { MailNotConfiguredError, MailService } from './mail.service';

import { NotificationStore } from '../../apps/notification-service/notifications/notification.store';
const databaseUrl = process.env.DATABASE_URL;
const isCi = process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true' || process.env.VERCEL === '1';
if (!databaseUrl && isCi) throw new Error('mail tests require DATABASE_URL.');
const describeDb = databaseUrl ? describe : describe.skip;

describe('unsubscribe token and digest email', () => {
  it('is signed for one person and purpose, and cannot be forged', () => {
    const id = randomUUID();
    const token = signUnsubscribeToken(id, 'secret');
    expect(verifyUnsubscribeToken(token, 'secret')).toBe(id);
    expect(verifyUnsubscribeToken(token, 'other-secret')).toBeNull();
    expect(verifyUnsubscribeToken(`${Buffer.from(randomUUID()).toString('base64url')}.${token.split('.')[1]}`, 'secret')).toBeNull();
    expect(verifyUnsubscribeToken('garbage', 'secret')).toBeNull();
  });

  it('escapes what people wrote, names the alert, and carries the one-click unsubscribe link', () => {
    const mail = renderDigestEmail({
      firstName: 'Asha',
      appUrl: 'https://app.test',
      historyUrl: 'https://app.test/notifications?alerts=1',
      unsubscribeUrl: 'https://app.test/unsubscribe?token=t',
      total: 1,
      items: [{ title: 'Jobs <script>alert(1)</script>', alertName: 'My "jobs"', excerpt: 'A "quoted" body', url: 'https://app.test/post/1' }],
    });
    expect(mail.subject).toBe('1 new match for your I2HUB alerts');
    expect(mail.html).not.toContain('<script>');
    expect(mail.html).toContain('&lt;script&gt;');
    expect(mail.html).toContain('>My &quot;jobs&quot;<');
    expect(mail.html).toContain('https://app.test/unsubscribe?token=t');
    expect(mail.html).not.toContain('See all matches');
    expect(mail.text).toContain('Stop these emails: https://app.test/unsubscribe?token=t');
  });

  it('says only the top ones are included and links to the rest when there are more', () => {
    const mail = renderDigestEmail({
      firstName: 'Asha',
      appUrl: 'https://app.test',
      historyUrl: 'https://app.test/notifications?alerts=1',
      unsubscribeUrl: 'https://app.test/unsubscribe?token=t',
      total: 27,
      items: Array.from({ length: 10 }, (_, i) => ({ title: `Post ${i}`, alertName: 'A', excerpt: null, url: `https://app.test/post/${i}` })),
    });
    expect(mail.subject).toBe('27 new matches for your I2HUB alerts');
    expect(mail.html).toContain('Showing your 10 most recent of 27 matches. See all of them on I2HUB.');
    expect(mail.html).toContain('href="https://app.test/notifications?alerts=1"');
    expect(mail.text).toContain('See all: https://app.test/notifications?alerts=1');
  });

  it('works out the India date and hour (UTC+5:30)', () => {
    expect(indiaClock(new Date('2026-11-08T03:29:00Z'))).toEqual({ date: '2026-11-08', hour: 8 });
    expect(indiaClock(new Date('2026-11-08T03:30:00Z'))).toEqual({ date: '2026-11-08', hour: 9 });
    expect(indiaClock(new Date('2026-11-08T19:00:00Z'))).toEqual({ date: '2026-11-09', hour: 0 });
  });
});

describeDb('Email digest and outbox (real database)', () => {
  jest.setTimeout(60_000); // other suites share this database and add emails to the same queue
  let module: TestingModule;
  let prisma: PrismaService;
  let outbox: EmailOutboxService;
  let digest: DigestService;
  let notifications: NotificationsService;
  const send = jest.fn(async (_message: Record<string, unknown>) => undefined);
  let configured = true;
  const mail = { isConfigured: () => configured, send: (m: Record<string, unknown>) => (configured ? send(m) : Promise.reject(new MailNotConfiguredError())) };
  const config = { get: (key: string, fallback?: string) => ({ JWT_SECRET: 'test-secret', WEB_APP_URL: 'https://app.test' }[key] ?? fallback) };

  const tag = () => randomUUID().replace(/-/g, '').slice(0, 8);
  const person = async (over: Record<string, unknown> = {}) => {
    const t = tag();
    return prisma.user.create({
      data: { fullName: `Mail ${t}`, firstName: 'Mail', lastName: t, username: `ml${t}`, email: `ml-${t}@iihub.test`, consentAt: new Date(), accountState: 'active', ...over },
    });
  };
  const digestOn = (userId: string, hour = 9) =>
    prisma.notificationPreference.upsert({ where: { userId }, create: { userId, emailDigest: true, digestHour: hour }, update: { emailDigest: true, digestHour: hour, lastDigestOn: null } });
  /** A published post, an alert, and the match between them (what the matcher records). */
  const matchFor = async (
    userId: string,
    over: { email?: boolean; bell?: boolean; enabled?: boolean; matchedAt?: Date; emailedAt?: Date | null; ruleId?: string; postDeleted?: boolean; title?: string } = {},
  ) => {
    const ruleId =
      over.ruleId ??
      (
        await prisma.notificationRule.create({
          data: { userId, name: 'Jobs for me', email: over.email ?? true, bell: over.bell ?? true, enabled: over.enabled ?? true, conditions: { tags: ['iot'] } },
        })
      ).id;
    const post = await prisma.post.create({
      data: {
        authorId: userId,
        accountType: 'individual',
        accountId: userId,
        postType: 'job_opening',
        status: 'published',
        title: over.title ?? 'Solar intern',
        body: 'Build things with sensors.',
        publishedAt: (await prisma.$queryRaw<[{ now: Date }]>`SELECT clock_timestamp() AS now`)[0].now /* database clock: alerts are stamped by Postgres */,
        ...(over.postDeleted ? { deletedAt: new Date() } : {}),
      },
    });
    const match = await prisma.alertMatch.create({
      data: { ruleId, userId, postId: post.id, matchedAt: over.matchedAt ?? new Date(NOW.getTime() - 3_600_000), emailedAt: over.emailedAt ?? null },
    });
    return { ruleId, post, match };
  };

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [PrismaModule],
      providers: [
        EmailOutboxService,
        DigestService,
        NotificationsService,
        NotificationStore,
        AuditService,
        { provide: MailService, useValue: mail },
        { provide: ConfigService, useValue: config },
        { provide: NotificationCacheService, useValue: { adjustUnread: async () => 1, setLatest: async () => undefined, refreshUnreadCount: async () => 0 } },
        { provide: NotificationsGateway, useValue: { emitToUser: () => undefined } },
      ],
    }).compile();
    prisma = module.get(PrismaService);
    outbox = module.get(EmailOutboxService);
    digest = module.get(DigestService);
    notifications = module.get(NotificationsService);
  });

  afterAll(async () => {
    await module.close();
  });

  beforeEach(async () => {
    send.mockClear();
    configured = true;
    // Earlier runs leave unsent emails behind; the worker sends oldest first, so clear them out.
    await prisma.emailOutbox.deleteMany({ where: { status: 'pending' } });
  }, 30_000);

  const NOW = new Date('2026-11-08T03:35:00Z'); // 09:05 in India
  const queuedFor = (userId: string) => prisma.emailOutbox.findMany({ where: { userId } });

  describe('daily digest', () => {
    it('queues one digest with the matches of the alerts set to email, and marks only those as emailed', async () => {
      const user = await person();
      await digestOn(user.id, 9);
      const first = await matchFor(user.id);
      const second = await matchFor(user.id, { ruleId: first.ruleId });
      const bellOnly = await matchFor(user.id, { email: false });

      expect(await digest.digestFor(user.id, '2026-11-08', NOW)).toBe(true);

      const [mailRow] = await queuedFor(user.id);
      expect(mailRow).toMatchObject({ kind: 'digest', status: 'pending', dedupeKey: `digest:${user.id}:2026-11-08` });
      expect(mailRow!.subject).toBe('2 new matches for your I2HUB alerts');
      expect(mailRow!.html).toContain('/unsubscribe?token=');
      expect(mailRow!.html).toContain('>Jobs for me<');
      // held for this email, but NOT marked emailed until it has really been sent
      for (const m of [first, second]) {
        expect(await prisma.alertMatch.findUniqueOrThrow({ where: { id: m.match.id } })).toMatchObject({ outboxId: mailRow!.id, emailedAt: null });
      }
      expect(await prisma.alertMatch.findUniqueOrThrow({ where: { id: bellOnly.match.id } })).toMatchObject({ outboxId: null, emailedAt: null });

      await outbox.drain();
      for (const m of [first, second]) {
        expect((await prisma.alertMatch.findUniqueOrThrow({ where: { id: m.match.id } })).emailedAt).not.toBeNull();
      }
      expect((await prisma.alertMatch.findUniqueOrThrow({ where: { id: bellOnly.match.id } })).emailedAt).toBeNull();
    });

    it('lists at most 10, newest first, says so, and keeps the rest owed for the next digest', async () => {
      const user = await person();
      await digestOn(user.id, 9);
      const { ruleId } = await matchFor(user.id, { title: 'Oldest', matchedAt: new Date(NOW.getTime() - 20 * 3_600_000) });
      for (let i = 0; i < 11; i += 1) {
        await matchFor(user.id, { ruleId, title: `Post ${i}`, matchedAt: new Date(NOW.getTime() - (11 - i) * 60_000) });
      }

      expect(await digest.digestFor(user.id, '2026-11-08', NOW)).toBe(true);

      const [mailRow] = await queuedFor(user.id);
      expect(mailRow!.subject).toBe('12 new matches for your I2HUB alerts');
      expect(mailRow!.html).toContain('Showing your 10 most recent of 12 matches');
      expect(mailRow!.html).toContain('Post 10');
      expect(mailRow!.html).not.toContain('Oldest');
      expect((mailRow!.html.match(/>Jobs for me</g) ?? []).length).toBe(10);

      // nothing is discarded: ten are held for this email, two are still owed (and none is marked emailed yet)
      expect(await prisma.alertMatch.count({ where: { userId: user.id, outboxId: mailRow!.id } })).toBe(10);
      expect(await prisma.alertMatch.count({ where: { userId: user.id, outboxId: null, emailedAt: null } })).toBe(2);
      expect(await prisma.alertMatch.count({ where: { userId: user.id } })).toBe(12);

      // the next day's digest carries only the two that were left out, never the ten already on their way
      expect(await digest.digestFor(user.id, '2026-11-09', new Date(NOW.getTime() + 86_400_000))).toBe(true);
      const rows = await queuedFor(user.id);
      expect(rows).toHaveLength(2);
      expect(rows.find((r) => r.dedupeKey.endsWith('2026-11-09'))!.subject).toBe('2 new matches for your I2HUB alerts');

      await outbox.drain();
      expect(await prisma.alertMatch.count({ where: { userId: user.id, emailedAt: null } })).toBe(0);
      expect(await prisma.alertMatch.count({ where: { userId: user.id } })).toBe(12); // every match is still in the history
    });

    it('sends a person only one digest a day, even if two workers run at once', async () => {
      const user = await person();
      await digestOn(user.id, 9);
      await matchFor(user.id);
      const results = await Promise.all([digest.digestFor(user.id, '2026-11-08', NOW), digest.digestFor(user.id, '2026-11-08', NOW)]);
      expect(results.filter(Boolean)).toHaveLength(1);
      expect(await queuedFor(user.id)).toHaveLength(1);

      await matchFor(user.id);
      expect(await digest.digestFor(user.id, '2026-11-08', NOW)).toBe(false); // a second run the same day
    });

    it('sends nothing, and marks nothing, when there is nothing to send', async () => {
      const quiet = await person();
      await digestOn(quiet.id, 9);
      expect(await digest.digestFor(quiet.id, '2026-11-08', NOW)).toBe(false);

      const off = await person();
      await prisma.notificationPreference.create({ data: { userId: off.id, emailDigest: false, digestHour: 9 } });
      const offMatch = await matchFor(off.id);
      expect(await digest.digestFor(off.id, '2026-11-08', NOW)).toBe(false);
      expect((await prisma.alertMatch.findUniqueOrThrow({ where: { id: offMatch.match.id } })).emailedAt).toBeNull();

      const stale = await person();
      await digestOn(stale.id, 9);
      const staleMatch = await matchFor(stale.id, { matchedAt: new Date(NOW.getTime() - 4 * 86_400_000) });
      expect(await digest.digestFor(stale.id, '2026-11-08', NOW)).toBe(false);
      expect(await queuedFor(stale.id)).toHaveLength(0);
      // too old for the email, but still in the history
      expect((await prisma.alertMatch.findUniqueOrThrow({ where: { id: staleMatch.match.id } })).emailedAt).toBeNull();
    });

    it('leaves out matches of an alert that is now off or no longer set to email, of a removed post, and of one already sent', async () => {
      const user = await person();
      await digestOn(user.id, 9);
      const switchedOff = await matchFor(user.id, { enabled: false });
      const noEmailNow = await matchFor(user.id, { email: false });
      const removed = await matchFor(user.id, { postDeleted: true });
      const alreadySent = await matchFor(user.id, { emailedAt: new Date() });
      expect(await digest.digestFor(user.id, '2026-11-08', NOW)).toBe(false);
      for (const m of [switchedOff, noEmailNow, removed]) {
        expect((await prisma.alertMatch.findUniqueOrThrow({ where: { id: m.match.id } })).emailedAt).toBeNull();
      }
      expect(alreadySent.match.emailedAt).not.toBeNull();
    });

    it('run() picks people by their hour, catching up two hours late but never early', async () => {
      const [onTime, late, early, tooLate] = [await person(), await person(), await person(), await person()];
      await digestOn(onTime.id, 9);
      await digestOn(late.id, 7); // 09:05 is within two hours of 7
      await digestOn(early.id, 10); // not yet
      await digestOn(tooLate.id, 5); // missed by more than two hours: tomorrow
      for (const u of [onTime, late, early, tooLate]) await matchFor(u.id);

      await digest.run(NOW);

      expect(await queuedFor(onTime.id)).toHaveLength(1);
      expect(await queuedFor(late.id)).toHaveLength(1);
      expect(await queuedFor(early.id)).toHaveLength(0);
      expect(await queuedFor(tooLate.id)).toHaveLength(0);
    });
  });

  describe('outbox', () => {
    const queue = (userId: string, key = randomUUID()) =>
      outbox.enqueue({ userId, kind: 'critical', subject: 'Hello', html: '<p>Hi</p>', text: 'Hi', dedupeKey: `t:${key}` });

    it('ignores a repeat of the same email', async () => {
      const user = await person();
      const key = randomUUID();
      expect(await queue(user.id, key)).toEqual(expect.any(String));
      expect(await queue(user.id, key)).toBeNull();
    });

    it('sends what is due to the person\'s address, once, and marks it sent', async () => {
      const user = await person();
      await queue(user.id);
      await outbox.drain();
      const sentToUser = send.mock.calls.filter(([m]) => m.to === user.email);
      expect(sentToUser).toHaveLength(1);
      expect((await queuedFor(user.id))[0]).toMatchObject({ status: 'sent' });

      await outbox.drain();
      expect(send.mock.calls.filter(([m]) => m.to === user.email)).toHaveLength(1);
    });

    it('retries a failure later, then gives up after five tries', async () => {
      const user = await person();
      await queue(user.id);
      send.mockImplementation(async (m) => {
        if (m.to === user.email) throw new Error('provider down');
      });
      await outbox.drain();
      let row = (await queuedFor(user.id))[0]!;
      expect(row).toMatchObject({ status: 'pending', attempts: 1 });
      expect(row.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());

      await prisma.emailOutbox.update({ where: { id: row.id }, data: { attempts: MAX_ATTEMPTS - 1, nextAttemptAt: new Date(Date.now() - 60_000) } });
      await outbox.drain();
      row = (await queuedFor(user.id))[0]!;
      expect(row.status).toBe('failed');
      send.mockReset();
      send.mockImplementation(async () => undefined);
    });

    it('waits, without counting a try, when no provider is configured', async () => {
      const user = await person();
      await queue(user.id);
      configured = false;
      expect(await outbox.drain()).toBe(0);
      expect((await queuedFor(user.id))[0]).toMatchObject({ status: 'pending', attempts: 0 });
    });

    it('does not email a person who has left', async () => {
      const user = await person({ deletedAt: new Date(), accountState: 'deleted' });
      await queue(user.id);
      await outbox.drain();
      expect(send.mock.calls.filter(([m]) => m.to === user.email)).toHaveLength(0);
    });

    it('deletes sent and given-up emails after 30 days, and keeps recent and pending ones', async () => {
      const user = await person();
      const old = new Date(Date.now() - 31 * 86_400_000);
      const mk = (status: string, createdAt: Date) =>
        prisma.emailOutbox.create({ data: { userId: user.id, kind: 'digest', subject: 's', html: 'h', text: 't', dedupeKey: `p:${randomUUID()}`, status, createdAt } });
      const [oldSent, oldFailed, oldPending, recent] = [await mk('sent', old), await mk('failed', old), await mk('pending', old), await mk('sent', new Date())];
      await outbox.purge();
      const left = (await queuedFor(user.id)).map((r) => r.id);
      expect(left).toEqual(expect.arrayContaining([oldPending.id, recent.id]));
      expect(left).not.toContain(oldSent.id);
      expect(left).not.toContain(oldFailed.id);
    });
  });

  describe('per-match email tracking', () => {
    const withDigest = async () => {
      const user = await person();
      await digestOn(user.id, 9);
      const made = await matchFor(user.id);
      await digest.digestFor(user.id, '2026-11-08', NOW);
      const row = (await queuedFor(user.id))[0]!;
      return { user, made, row };
    };
    const fresh = (id: string) => prisma.alertMatch.findUniqueOrThrow({ where: { id } });

    it('does not mark a match emailed while its email is waiting, or when sending fails', async () => {
      const { user, made } = await withDigest();
      send.mockImplementation(async (m) => {
        if (m.to === user.email) throw new Error('provider down');
      });
      await outbox.drain();
      expect(await fresh(made.match.id)).toMatchObject({ emailedAt: null });
      expect((await fresh(made.match.id)).outboxId).not.toBeNull(); // still held, not offered to a second email
      send.mockReset();
      send.mockImplementation(async () => undefined);
    });

    it('gives the matches back when the email is finally given up on, so they are owed again', async () => {
      const { user, made, row } = await withDigest();
      send.mockImplementation(async (m) => {
        if (m.to === user.email) throw new Error('provider down');
      });
      await prisma.emailOutbox.update({ where: { id: row.id }, data: { attempts: MAX_ATTEMPTS - 1, nextAttemptAt: new Date(Date.now() - 60_000) } });
      await outbox.drain();
      expect((await queuedFor(user.id))[0]).toMatchObject({ status: 'failed' });
      expect(await fresh(made.match.id)).toMatchObject({ outboxId: null, emailedAt: null });
      send.mockReset();
      send.mockImplementation(async () => undefined);

      // owed again: tomorrow's digest includes it
      expect(await digest.digestFor(user.id, '2026-11-09', new Date(NOW.getTime() + 86_400_000))).toBe(true);
    });

    it('never emails the same match twice', async () => {
      const { user, made } = await withDigest();
      await outbox.drain();
      expect((await fresh(made.match.id)).emailedAt).not.toBeNull();
      expect(await digest.digestFor(user.id, '2026-11-09', new Date(NOW.getTime() + 86_400_000))).toBe(false);
    });

    it('sends no email at all when email is not enabled on the alert, yet keeps the match', async () => {
      const user = await person();
      await digestOn(user.id, 9);
      const made = await matchFor(user.id, { email: false });
      expect(await digest.digestFor(user.id, '2026-11-08', NOW)).toBe(false);
      expect(await queuedFor(user.id)).toHaveLength(0);
      expect(await prisma.alertMatch.count({ where: { id: made.match.id } })).toBe(1);
    });
  });

  describe('critical notifications', () => {
    it('are emailed at once whatever the person switched off, and other kinds are not', async () => {
      const user = await person();
      await prisma.notificationPreference.create({ data: { userId: user.id, inApp: false, emailDigest: false } });

      await notifications.write({
        userId: user.id,
        type: NotificationType.VERIFICATION_APPROVED,
        title: 'Acme Labs is verified',
        eventId: randomUUID(),
      });
      await notifications.write({ userId: user.id, type: NotificationType.WALLET_CHANGE, title: 'Credits', eventId: randomUUID() });

      const rows = await queuedFor(user.id);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ kind: 'critical', subject: 'Acme Labs is verified' });
      expect(rows[0]!.html).toContain('/settings/security');
    });

    it('keeps the same event from being emailed twice', async () => {
      const user = await person();
      const eventId = randomUUID();
      const input = { userId: user.id, type: NotificationType.SECURITY_ALERT, title: 'Your password was changed', eventId };
      await notifications.write(input);
      await notifications.write(input);
      expect(await queuedFor(user.id)).toHaveLength(1);
    });
  });

  describe('unsubscribe', () => {
    it('switches the digest off, keeps the rest of the preferences, and leaves a trail', async () => {
      const user = await person();
      await prisma.notificationPreference.create({ data: { userId: user.id, emailDigest: true, digestHour: 18, inAppLikes: false } });

      await notifications.unsubscribeDigest(user.id);

      const pref = await prisma.notificationPreference.findUniqueOrThrow({ where: { userId: user.id } });
      expect(pref).toMatchObject({ emailDigest: false, digestHour: 18, inAppLikes: false });
      const trail = await prisma.auditLog.findFirst({ where: { actorId: user.id, action: 'notification_pref_change' } });
      expect(trail).not.toBeNull();
    });
  });
});
