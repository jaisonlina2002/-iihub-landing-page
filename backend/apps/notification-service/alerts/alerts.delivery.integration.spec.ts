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
if (!databaseUrl && isCi) throw new Error('alert delivery tests require DATABASE_URL.');
const describeDb = databaseUrl ? describe : describe.skip;

/**
 * Alert matches through the REAL notification service: the notification row, its details, the
 * unread counter and the live push. Only the Redis counter and the socket server are stand-ins,
 * so what was asked of them can be read back. Also: the list has no cap of 10, and matching
 * jobs survive a worker that dies.
 */
describeDb('Alert matches reach the notification centre (real database)', () => {
  let module: TestingModule;
  let prisma: PrismaService;
  let notes: ReturnType<typeof notificationsTable>;
  let alerts: AlertsService;
  let matcher: AlertMatcherService;
  let notifications: NotificationsService;
  const unread = new Map<string, number>();
  const adjustUnread = jest.fn(async (userId: string, delta: number) => {
    unread.set(userId, (unread.get(userId) ?? 0) + delta);
    return unread.get(userId)!;
  });
  const emitToUser = jest.fn((_userId: string, _payload: unknown) => undefined);

  const tag = () => randomUUID().slice(0, 8);
  const person = async () => {
    const t = tag();
    return (
      await prisma.user.create({
        data: { fullName: `Dlv ${t}`, firstName: 'Dlv', lastName: t, username: `dl${t}`, email: `dlv-${t}@iihub.test`, consentAt: new Date(), accountState: 'active' },
      })
    ).id;
  };
  const publish = async (authorId: string, title: string) =>
    (
      await prisma.post.create({
        data: {
          authorId,
          accountType: 'individual',
          accountId: authorId,
          postType: 'job_opening',
          status: 'published',
          title,
          body: 'Looking for a data analyst with SQL.',
          details: { location: 'Trichy' },
          publishedAt: (await prisma.$queryRaw<[{ now: Date }]>`SELECT clock_timestamp() AS now`)[0].now /* database clock: alerts are stamped by Postgres */,
        },
        select: { id: true },
      })
    ).id;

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
        { provide: NotificationsGateway, useValue: { emitToUser } },
      ],
    }).compile();
    prisma = module.get(PrismaService);
    notes = notificationsTable(module.get(NotificationStore, { strict: false }));
    alerts = module.get(AlertsService);
    matcher = module.get(AlertMatcherService);
    notifications = module.get(NotificationsService);
  });

  afterAll(async () => {
    await module.close();
  });

  it('stores the notification with its details, adds one to the unread count, and pushes it live', async () => {
    const author = await person();
    const sub = await person();
    const made = await alerts.create(sub, { name: 'Jobs in Trichy', conditions: { postTypes: ['job_opening'], place: { cities: ['trichy'] } } });
    const postId = await publish(author, 'Data Analyst');

    await matcher.run(postId);

    const row = await notes.findFirstOrThrow({ where: { userId: sub, type: 'custom_match' } });
    expect(row).toMatchObject({ title: 'Data Analyst', entityType: 'post', entityId: postId, actorId: author, isRead: false });
    expect(row.body).toContain('data analyst');
    expect(row.data).toMatchObject({ alertName: 'Jobs in Trichy', ruleId: made.id, publishedAt: expect.any(String) });
    expect(adjustUnread).toHaveBeenCalledWith(sub, 1);
    expect(unread.get(sub)).toBe(1);
    expect(emitToUser).toHaveBeenCalledWith(
      sub,
      expect.objectContaining({ count: 1, latest: expect.objectContaining({ id: row.id, data: expect.objectContaining({ alertName: 'Jobs in Trichy' }) }) }),
    );
  });

  it('keeps every match in the notification list with no cap of 10, paged by cursor', async () => {
    const author = await person();
    const sub = await person();
    // A keyword only this test's posts carry: other suites publish job openings
    // into the same database at the same time, and a plain "all jobs" alert
    // would match them too (the count then drifts, e.g. 27 instead of 23).
    const token = `pagecheck${Math.random().toString(36).slice(2, 10)}`;
    await alerts.create(sub, { name: 'All jobs', conditions: { postTypes: ['job_opening'], keywords: [token] } });
    for (let i = 0; i < 23; i += 1) await matcher.run(await publish(author, `Job ${i} ${token}`));

    const seen: string[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 10; page += 1) {
      const result = await notifications.list(sub, { limit: '10', ...(cursor ? { cursor } : {}) } as never);
      seen.push(...result.items.map((i) => i.id));
      cursor = result.nextCursor ?? undefined;
      if (!cursor) break;
    }
    expect(seen).toHaveLength(23);
    expect(new Set(seen).size).toBe(23);
    expect(await prisma.alertMatch.count({ where: { userId: sub } })).toBe(23);
  }, 60_000);

  it('survives a worker that dies: the job is held for a while, then another worker finishes it', async () => {
    const author = await person();
    const sub = await person();
    const made = await alerts.create(sub, { name: 'Jobs', conditions: { postTypes: ['job_opening'] } });
    const postId = await publish(author, 'Survivor');
    // Other suites leave jobs behind in the shared test database, so drain generously below.
    await prisma.alertMatchJob.create({ data: { postId } });

    // Worker 1 claims the job and dies before finishing (the lease is set, the job stays pending).
    await prisma.$executeRaw`UPDATE alert_match_jobs SET attempts = attempts + 1, next_attempt_at = now() + make_interval(mins => ${JOB_LEASE_MINUTES}) WHERE post_id = ${postId}::uuid`;
    await matcher.drain(5000); // worker 2 must leave it alone: the lease is still running
    // Only this test's post: drain() also finishes other suites' jobs, which
    // this broad alert may match.
    expect(await prisma.alertMatch.count({ where: { ruleId: made.id, postId } })).toBe(0);
    expect(await prisma.alertMatchJob.findUnique({ where: { postId } })).toMatchObject({ status: 'pending', attempts: 1 });

    // The lease runs out: the next worker picks it up and finishes it.
    await prisma.alertMatchJob.update({ where: { postId }, data: { nextAttemptAt: new Date(Date.now() - 1000) } });
    await matcher.drain(5000);
    expect(await prisma.alertMatch.count({ where: { ruleId: made.id, postId } })).toBe(1);
    expect(await prisma.alertMatchJob.findUnique({ where: { postId } })).toMatchObject({ status: 'done', attempts: 2 });
  }, 60_000);

  it('records and lists the match but writes no notification when the person switched alert matches off, or the whole centre off', async () => {
    const author = await person();
    const alertsOff = await person();
    const centreOff = await person();
    const normal = await person();
    for (const id of [alertsOff, centreOff, normal]) await alerts.create(id, { name: 'Jobs', conditions: { postTypes: ['job_opening'] } });
    await prisma.notificationPreference.create({ data: { userId: alertsOff, inAppAlerts: false } });
    await prisma.notificationPreference.create({ data: { userId: centreOff, inApp: false } });

    await matcher.run(await publish(author, 'Switches'));

    expect(await notes.count({ where: { userId: alertsOff, type: 'custom_match' } })).toBe(0);
    expect(await notes.count({ where: { userId: centreOff, type: 'custom_match' } })).toBe(0);
    expect(await notes.count({ where: { userId: normal, type: 'custom_match' } })).toBe(1);
    for (const id of [alertsOff, centreOff, normal]) expect(await prisma.alertMatch.count({ where: { userId: id } })).toBe(1);
    expect((await alerts.history(alertsOff, {})).items[0]).toMatchObject({ inBell: false });
  });
});
