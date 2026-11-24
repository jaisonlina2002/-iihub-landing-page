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
import { AlertMatcherService } from './alert-matcher.service';
import { AlertsService } from './alerts.service';

import { NotificationStore } from '../notifications/notification.store';
const databaseUrl = process.env.DATABASE_URL;
const isCi = process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true' || process.env.VERCEL === '1';
if (!databaseUrl && isCi) throw new Error('alert archive tests require DATABASE_URL.');
const describeDb = databaseUrl ? describe : describe.skip;

/**
 * B.2: deleting a custom alert archives it (soft-delete) so match history the
 * user may still want is not silently destroyed. Archived alerts are hidden
 * from the active list, keep their matches on the Alerts window, and never
 * match again. Account erasure still hard-deletes (covered separately).
 */
describeDb('Alert archive (real database)', () => {
  let module: TestingModule;
  let prisma: PrismaService;
  let alerts: AlertsService;
  let matcher: AlertMatcherService;

  const tag = () => randomUUID().slice(0, 8);
  const person = async () => {
    const t = tag();
    return (
      await prisma.user.create({
        data: { fullName: `Arc ${t}`, firstName: 'Arc', lastName: t, username: `ar${t}`, email: `arc-${t}@iihub.test`, consentAt: new Date(), accountState: 'active' },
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
        { provide: NotificationCacheService, useValue: { adjustUnread: async () => 1, setLatest: async () => undefined, refreshUnreadCount: async () => 1 } },
        { provide: NotificationsGateway, useValue: { emitToUser: jest.fn(() => undefined) } },
      ],
    }).compile();
    prisma = module.get(PrismaService);
    alerts = module.get(AlertsService);
    matcher = module.get(AlertMatcherService);
  });

  afterAll(async () => {
    await module.close();
  });

  it('archives on delete: rule kept with deleted_at, matches kept, list hidden, no new matches', async () => {
    const author = await person();
    const sub = await person();
    const made = await alerts.create(sub, { name: 'Jobs', conditions: { postTypes: ['job_opening'] } });
    const p1 = await publish(author, 'Before delete');
    await matcher.run(p1);
    expect(await prisma.alertMatch.count({ where: { ruleId: made.id } })).toBe(1);

    const res = await alerts.remove(sub, made.id);
    expect(res.archived).toBe(true);

    const row = await prisma.notificationRule.findUniqueOrThrow({ where: { id: made.id } });
    expect(row.deletedAt).not.toBeNull();
    expect(row.enabled).toBe(false);
    // Anchors are gone: the archived rule can never be a match candidate again.
    expect(await prisma.notificationRuleAnchor.count({ where: { ruleId: made.id } })).toBe(0);
    // History is kept.
    expect(await prisma.alertMatch.count({ where: { ruleId: made.id } })).toBe(1);
    const history = await alerts.history(sub, {});
    expect(history.items.map((i) => i.alert.id)).toEqual([made.id]);
    // A new matching post does not match the archived alert.
    const p2 = await publish(author, 'After delete');
    await matcher.run(p2);
    expect(await prisma.alertMatch.count({ where: { ruleId: made.id } })).toBe(1);
    // The active list hides the archived alert.
    expect((await alerts.list(sub)).items.map((i) => i.id)).not.toContain(made.id);
    // Audit row says archived, not destroyed.
    const audit = await prisma.auditLog.findFirst({ where: { action: 'alert_delete', entityId: made.id } });
    expect(audit?.newValue).toMatchObject({ archived: true });
  }, 60_000);

  it('a second delete is a 404 and the slot is freed for a new alert', async () => {
    const sub = await person();
    const made = await alerts.create(sub, { name: 'Jobs', conditions: { postTypes: ['job_opening'] } });
    await alerts.remove(sub, made.id);
    await expect(alerts.remove(sub, made.id)).rejects.toThrow('Alert not found');
    const next = await alerts.create(sub, { name: 'Jobs again', conditions: { postTypes: ['job_opening'] } });
    expect(next.id).not.toBe(made.id);
  }, 60_000);
});
