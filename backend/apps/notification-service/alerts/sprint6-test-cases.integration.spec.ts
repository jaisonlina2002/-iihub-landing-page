/// <reference types="jest" />

import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { jest } from '@jest/globals';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';

import { AuditService } from '../../../libs/audit/audit.service';
import { NotificationCacheService } from '../notifications/notification-cache.service';
import { NotificationsGateway } from '../notifications/notifications.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaModule } from '../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { AlertMatcherService, JOB_LEASE_MINUTES } from './alert-matcher.service';
import { AlertsService } from './alerts.service';

import { notificationsTable } from '../../../test/support/notifications-table';
import { NotificationStore } from '../notifications/notification.store';
const databaseUrl = process.env.DATABASE_URL;
const isCi = process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true' || process.env.VERCEL === '1';
if (!databaseUrl && isCi) throw new Error('sprint 6 alert test cases require DATABASE_URL.');
const describeDb = databaseUrl ? describe : describe.skip;

/**
 * Sprint 6 test plan, TC_NOTIF_014, 015 and 016, through the real matcher and the real
 * notification service on the real tables. Every person, alert and post is created here with a
 * unique tag, and every assertion is scoped to them, so leftover rows from other suites cannot
 * change the result. (audit_log is append-only, so the people stay in the test database.)
 */
describeDb('Sprint 6 custom-alert test cases (real database)', () => {
  jest.setTimeout(60_000);
  let module: TestingModule;
  let prisma: PrismaService;
  let notes: ReturnType<typeof notificationsTable>;
  let alerts: AlertsService;
  let matcher: AlertMatcherService;
  const adjustUnread = jest.fn(async (_userId: string, _delta: number) => 1);

  const tag = () => randomUUID().slice(0, 8);
  const person = async () => {
    const t = tag();
    return (
      await prisma.user.create({
        data: { fullName: `S6 ${t}`, firstName: 'S6', lastName: t, username: `s6${t}`, email: `s6-${t}@iihub.test`, consentAt: new Date(), accountState: 'active', dateOfBirth: new Date('1995-01-01') },
      })
    ).id;
  };
  const publish = async (authorId: string, title: string, publishedAt = new Date()) =>
    (
      await prisma.post.create({
        data: { authorId, accountType: 'individual', accountId: authorId, postType: 'job_opening', status: 'published', title, body: 'Data analyst with SQL.', publishedAt },
        select: { id: true },
      })
    ).id;
  const customMatches = (userId: string) => notes.findMany({ where: { userId, type: 'custom_match' } });

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [PrismaModule],
      providers: [
        AlertsService,
        AlertMatcherService,
        NotificationsService,
        NotificationStore,
        AuditService,
        { provide: ConfigService, useValue: { get: (_k: string, d?: string) => d } },
        { provide: NotificationCacheService, useValue: { adjustUnread, setLatest: async () => undefined, refreshUnreadCount: async () => 0 } },
        { provide: NotificationsGateway, useValue: { emitToUser: () => undefined } },
      ],
    }).compile();
    prisma = module.get(PrismaService);
    notes = notificationsTable(module.get(NotificationStore, { strict: false }));
    alerts = module.get(AlertsService);
    matcher = module.get(AlertMatcherService);
  });

  afterAll(async () => {
    await module.close();
  });

  it('TC_NOTIF_014: only posts published after the alert match: P2 is matched and notified, P1 never', async () => {
    const author = await person();
    const p1 = await publish(author, 'P1 before the alert', new Date(Date.now() - 3_600_000));
    const sub = await person();
    const made = await alerts.create(sub, { name: 'Jobs', conditions: { postTypes: ['job_opening'] } });
    const p2 = await publish(author, 'P2 after the alert');

    await matcher.run(p1);
    await matcher.run(p2);

    // Only this test's two posts are judged: other suites publish job openings
    // into the same database, and this broad alert may match those too.
    const mine = [p1, p2];
    expect(
      await prisma.alertMatch.findMany({ where: { ruleId: made.id, postId: { in: mine } }, select: { postId: true } }),
    ).toEqual([{ postId: p2 }]);
    expect((await customMatches(sub)).map((n) => n.entityId).filter((id) => mine.includes(id as string))).toEqual([p2]);
  });

  it('TC_NOTIF_015: running the matcher twice gives one match row and one notification', async () => {
    const author = await person();
    const sub = await person();
    const made = await alerts.create(sub, { name: 'Jobs', conditions: { postTypes: ['job_opening'] } });
    const postId = await publish(author, 'Twice');

    await matcher.run(postId);
    await matcher.run(postId);

    expect(await prisma.alertMatch.count({ where: { ruleId: made.id, postId } })).toBe(1);
    expect((await customMatches(sub)).filter((n) => n.entityId === postId)).toHaveLength(1);
  });

  it('TC_NOTIF_015: two workers at once still give one match row, one notification and one unread count', async () => {
    const author = await person();
    const sub = await person();
    const made = await alerts.create(sub, { name: 'Jobs', conditions: { postTypes: ['job_opening'] } });
    const postId = await publish(author, 'Two workers');
    adjustUnread.mockClear();

    await Promise.all([matcher.run(postId), matcher.run(postId)]);

    expect(await prisma.alertMatch.count({ where: { ruleId: made.id, postId } })).toBe(1);
    expect((await customMatches(sub)).filter((n) => n.entityId === postId)).toHaveLength(1);
    expect(adjustUnread.mock.calls.filter(([id]) => id === sub)).toHaveLength(1);
  });

  it('TC_NOTIF_015: the database itself refuses a second (alert, post) row and a repeated event id', async () => {
    const author = await person();
    const sub = await person();
    const made = await alerts.create(sub, { name: 'Jobs', conditions: { postTypes: ['job_opening'] } });
    const postId = await publish(author, 'Unique');
    await matcher.run(postId);

    await expect(prisma.alertMatch.create({ data: { ruleId: made.id, userId: sub, postId } })).rejects.toMatchObject({ code: 'P2002' });
    const [existing] = await customMatches(sub);
    await expect(
      notes.create({ data: { userId: sub, type: 'custom_match', title: 'again', eventId: existing!.eventId } }),
    ).rejects.toMatchObject({ code: 11000 }); // MongoDB duplicate key on the unique (user_id, event_id) index
  });

  it('TC_NOTIF_016: a job claimed by a worker that dies is left alone during the lease, then finished once by the next worker', async () => {
    const author = await person();
    const sub = await person();
    const made = await alerts.create(sub, { name: 'Jobs', conditions: { postTypes: ['job_opening'] } });
    const postId = await publish(author, 'Survivor');
    await prisma.alertMatchJob.create({ data: { postId } });

    // Worker 1 claims the job (lease set, attempt counted) and dies before finishing.
    await prisma.$executeRaw`UPDATE alert_match_jobs SET attempts = attempts + 1, next_attempt_at = now() + make_interval(mins => ${JOB_LEASE_MINUTES}) WHERE post_id = ${postId}::uuid`;
    await matcher.drain(5000);
    // Only this test's post: drain() also finishes other suites' jobs.
    expect(await prisma.alertMatch.count({ where: { ruleId: made.id, postId } })).toBe(0);
    expect(await prisma.alertMatchJob.findUnique({ where: { postId } })).toMatchObject({ status: 'pending', attempts: 1 });

    // The lease ends: another worker finishes it, and a further run does not repeat it.
    await prisma.alertMatchJob.update({ where: { postId }, data: { nextAttemptAt: new Date(Date.now() - 1000) } });
    await matcher.drain(5000);
    await matcher.drain(5000);
    expect(await prisma.alertMatchJob.findUnique({ where: { postId } })).toMatchObject({ status: 'done', attempts: 2 });
    expect(await prisma.alertMatch.count({ where: { ruleId: made.id, postId } })).toBe(1);
    expect((await customMatches(sub)).filter((n) => n.entityId === postId)).toHaveLength(1);
  });
});
