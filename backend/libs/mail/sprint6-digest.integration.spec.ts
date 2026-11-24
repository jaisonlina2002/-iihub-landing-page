/// <reference types="jest" />

import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { jest } from '@jest/globals';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';

import { AuditService } from '../audit/audit.service';
import { NotificationCacheService } from '../../apps/notification-service/notifications/notification-cache.service';
import { NotificationsGateway } from '../../apps/notification-service/notifications/notifications.gateway';
import { NotificationsService } from '../../apps/notification-service/notifications/notifications.service';
import { PrismaModule } from '../database/postgres/prisma.module';
import { PrismaService } from '../database/postgres/prisma.service';
import { DigestService } from './digest.service';
import { EmailOutboxService } from './email-outbox.service';
import { MailService } from './mail.service';

import { NotificationStore } from '../../apps/notification-service/notifications/notification.store';
const databaseUrl = process.env.DATABASE_URL;
const isCi = process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true' || process.env.VERCEL === '1';
if (!databaseUrl && isCi) throw new Error('sprint 6 digest test case requires DATABASE_URL.');
const describeDb = databaseUrl ? describe : describe.skip;

/**
 * Sprint 6 test plan, TC_NOTIF_017: at most 10 posts in the digest, the rest stay owed, and a
 * match is marked emailed only after the send. Own people and own matches only.
 */
describeDb('TC_NOTIF_017 email digest cap (real database)', () => {
  jest.setTimeout(60_000);
  let module: TestingModule;
  let prisma: PrismaService;
  let outbox: EmailOutboxService;
  let digest: DigestService;
  const send = jest.fn(async (_message: Record<string, unknown>) => undefined);
  const mail = { isConfigured: () => true, send: (m: Record<string, unknown>) => send(m) };
  const NOW = new Date('2026-11-08T03:35:00Z'); // 09:05 in India
  const NEXT_DAY = new Date(NOW.getTime() + 86_400_000);

  /** Other suites leave unsent mail in the shared queue; keep draining until this person's mail has gone. */
  const sendAll = async (userId: string) => {
    for (let i = 0; i < 100; i += 1) {
      if ((await prisma.emailOutbox.count({ where: { userId, status: 'pending' } })) === 0) return;
      await outbox.drain();
    }
    throw new Error('the queue never reached this test email');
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
        { provide: ConfigService, useValue: { get: (key: string, fallback?: string) => ({ JWT_SECRET: 'test-secret', WEB_APP_URL: 'https://app.test' }[key] ?? fallback) } },
        { provide: NotificationCacheService, useValue: { adjustUnread: async () => 1, setLatest: async () => undefined, refreshUnreadCount: async () => 0 } },
        { provide: NotificationsGateway, useValue: { emitToUser: () => undefined } },
      ],
    }).compile();
    prisma = module.get(PrismaService);
    outbox = module.get(EmailOutboxService);
    digest = module.get(DigestService);
  });

  afterAll(async () => {
    await module.close();
  });

  it('TC_NOTIF_017: 12 matches give 10 listed with "10 most recent of 12" and a link; 2 stay owed; emailed only after the send', async () => {
    const t = randomUUID().replace(/-/g, '').slice(0, 8);
    const user = await prisma.user.create({
      data: { fullName: `Dg ${t}`, firstName: 'Dg', lastName: t, username: `dg${t}`, email: `dg-${t}@iihub.test`, consentAt: new Date(), accountState: 'active' },
    });
    await prisma.notificationPreference.create({ data: { userId: user.id, emailDigest: true, digestHour: 9 } });
    const rule = await prisma.notificationRule.create({ data: { userId: user.id, name: `Rule ${t}`, email: true, bell: true, enabled: true, conditions: { tags: ['iot'] } } });
    const matchIds: string[] = [];
    for (let i = 0; i < 12; i += 1) {
      const post = await prisma.post.create({
        data: { authorId: user.id, accountType: 'individual', accountId: user.id, postType: 'job_opening', status: 'published', title: `Match ${t} #${String(i).padStart(2, '0')}`, body: 'Sensors.', publishedAt: (await prisma.$queryRaw<[{ now: Date }]>`SELECT clock_timestamp() AS now`)[0].now /* database clock: alerts are stamped by Postgres */ },
      });
      // #00 is the oldest, #11 the newest.
      const match = await prisma.alertMatch.create({ data: { ruleId: rule.id, userId: user.id, postId: post.id, matchedAt: new Date(NOW.getTime() - (12 - i) * 60_000) } });
      matchIds.push(match.id);
    }
    const state = async () => {
      const rows = await prisma.alertMatch.findMany({ where: { userId: user.id }, select: { id: true, outboxId: true, emailedAt: true } });
      const byId = new Map(rows.map((r) => [r.id, r]));
      return matchIds.map((id) => byId.get(id)!);
    };

    // 1. The digest is queued: 10 listed, newest first, with the note and the link to the rest.
    expect(await digest.digestFor(user.id, '2026-11-08', NOW)).toBe(true);
    const [first] = await prisma.emailOutbox.findMany({ where: { userId: user.id } });
    expect(first!.subject).toBe('12 new matches for your I2HUB alerts');
    expect(first!.html).toContain('Showing your 10 most recent of 12 matches');
    expect(first!.html).toContain('See all matches');
    expect(first!.html).toContain('https://app.test');
    for (let i = 2; i < 12; i += 1) expect(first!.html).toContain(`#${String(i).padStart(2, '0')}`);
    for (const i of ['00', '01']) expect(first!.html).not.toContain(`#${i}`);

    // 2. Two are still owed (not held by any email); none is marked emailed before the send.
    const queued = await state();
    expect(queued.filter((m) => m.outboxId === first!.id)).toHaveLength(10);
    expect(queued.filter((m) => m.outboxId === null)).toHaveLength(2);
    expect(queued.every((m) => m.emailedAt === null)).toBe(true);

    // 3. The send marks exactly the ten listed as emailed.
    await sendAll(user.id);
    expect((await prisma.emailOutbox.findUniqueOrThrow({ where: { id: first!.id } })).status).toBe('sent');
    const sent = await state();
    expect(sent.filter((m) => m.emailedAt !== null)).toHaveLength(10);
    expect(sent.slice(0, 2).every((m) => m.emailedAt === null)).toBe(true); // the two oldest are the ones owed

    // 4. The next day's digest carries only the two owed matches, and then nothing is owed.
    expect(await digest.digestFor(user.id, '2026-11-09', NEXT_DAY)).toBe(true);
    const second = (await prisma.emailOutbox.findMany({ where: { userId: user.id } })).find((r) => r.id !== first!.id)!;
    expect(second.subject).toBe('2 new matches for your I2HUB alerts');
    expect(second.html).toContain('#00');
    expect(second.html).toContain('#01');
    expect(second.html).not.toContain('most recent of');
    await sendAll(user.id);
    expect((await state()).every((m) => m.emailedAt !== null)).toBe(true);
    expect(await prisma.alertMatch.count({ where: { userId: user.id } })).toBe(12); // nothing was thrown away
  });
});
