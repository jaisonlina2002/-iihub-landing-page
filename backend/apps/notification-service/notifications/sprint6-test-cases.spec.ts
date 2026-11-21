import { describe, expect, it, jest } from '@jest/globals';
import { BadRequestException, ValidationPipe } from '@nestjs/common';

import { parseConditions } from '../alerts/alert-conditions';
import { parseAlertText } from '../alerts/alert-parser';
import type { AuditService } from '../../../libs/audit/audit.service';
import { UpdateNotificationPreferencesDto } from './dto/preferences.dto';
import type { NotificationCacheService } from './notification-cache.service';
import type { NotificationsGateway } from './notifications.gateway';
import { NotificationsService } from './notifications.service';

/**
 * Sprint 6 test plan, cases TC_NOTIF_013, 018 and 019 (no database needed).
 * 014-017 live in alerts/sprint6-test-cases.integration.spec.ts and
 * mail/sprint6-digest.integration.spec.ts.
 */

describe('TC_NOTIF_013: a sentence is read into editable conditions with warnings', () => {
  const SENTENCE = 'Data Analyst jobs requiring SQL or Python around Trichy posted in the last 24 hours';

  it('TC_NOTIF_013: reads job type, Trichy, all of "data analyst", any of "sql or python"', () => {
    const r = parseAlertText(SENTENCE);
    expect(r.conditions).toEqual({
      postTypes: ['job_opening'],
      place: { cities: ['trichy'] },
      keywordsAll: ['data', 'analyst'],
      keywords: ['sql', 'python'],
    });
    expect(r.understood.map((u) => u.kind)).toEqual(['category', 'place', 'words_all', 'skills']);
  });

  it('TC_NOTIF_013: explains the time window instead of silently dropping it', () => {
    const { ignored } = parseAlertText(SENTENCE);
    expect(ignored).toEqual([
      expect.objectContaining({ text: 'in the last 24 hours', level: 'info', reason: expect.stringContaining('after you save') }),
    ]);
  });

  it('TC_NOTIF_013: the result can be edited before Save and still passes the normal check', () => {
    const { conditions } = parseAlertText(SENTENCE);
    expect(() => parseConditions(conditions)).not.toThrow();
    const edited = { ...conditions, place: { cities: ['chennai'] }, keywords: ['sql'] };
    expect(parseConditions(edited)).toMatchObject({ place: { cities: ['chennai'] }, keywords: ['sql'], keywordsAll: ['data', 'analyst'] });
  });
});

interface Pref {
  userId: string;
  [key: string]: unknown;
}

/** A tiny in-memory preference table plus recorders for the bell and the email queue. */
function setup() {
  const prefs: Pref[] = [];
  const notifications: { type: string; userId: string }[] = [];
  const queued: { kind: string; dedupeKey: string }[] = [];
  const defaults = {
    inApp: true, emailDigest: false, customJobs: false, customCity: false, customCollege: false,
    inAppLikes: true, inAppComments: true, inAppConnections: true, inAppFollowing: true, inAppWallet: true,
    digestHour: 9, inAppAlerts: true, emailWalletTopup: false, emailWalletSpend: false,
  };
  const prisma = {
    user: { findUnique: jest.fn(async ({ where }: { where: { id: string } }) => ({ id: where.id, firstName: 'Asha', fullName: 'Asha Rao', username: 'asha', avatarUrl: null })) },
    notificationPreference: {
      findUnique: jest.fn(async ({ where }: { where: { userId: string } }) => prefs.find((p) => p.userId === where.userId) ?? null),
      upsert: jest.fn(async ({ create }: { create: Pref }) => {
        const row = { ...defaults, ...create };
        prefs.push(row);
        return row;
      }),
      update: jest.fn(async ({ where, data }: { where: { userId: string }; data: Record<string, unknown> }) => Object.assign(prefs.find((p) => p.userId === where.userId)!, data)),
    },
  };
  // The MongoDB notification store, in memory.
  const store = {
    insert: jest.fn(async (data: { type: string; userId: string }) => (notifications.push(data), { id: `n${notifications.length}`, ...data, body: null, title: '' })),
  };
  const cache = { adjustUnread: jest.fn(async () => 1), setLatest: jest.fn(async () => undefined) };
  const gateway = { emitToUser: jest.fn() };
  const audit = { logAction: jest.fn(async () => undefined) };
  const outbox = { enqueue: jest.fn(async (mail: { kind: string; dedupeKey: string }) => (queued.push(mail), 'id')) };
  const config = { get: (key: string, fallback?: string) => (key === 'WEB_APP_URL' ? 'https://app.test' : fallback) };
  const service = new NotificationsService(
    prisma as never,
    cache as unknown as NotificationCacheService,
    gateway as unknown as NotificationsGateway,
    audit as unknown as AuditService,
    store as never,
    outbox as never,
    config as never,
  );
  return { service, prisma, notifications, queued };
}

describe('TC_NOTIF_018: Account & Security cannot be turned off', () => {
  // The same pipe options main.ts uses for every request.
  const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
  const put = (body: object) => pipe.transform(body, { type: 'body', metatype: UpdateNotificationPreferencesDto });

  it.each([['accountSecurityInApp'], ['accountSecurityEmail']])('TC_NOTIF_018: PUT preferences with %s false is a 400 with a clear message', async (field) => {
    const error = await put({ [field]: false }).then(
      () => null,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(BadRequestException);
    const response = (error as BadRequestException).getResponse() as { statusCode: number; message: string[] };
    expect(response.statusCode).toBe(400);
    expect(response.message.join(' ')).toMatch(/cannot be turned off/);
  });

  it('TC_NOTIF_018: nothing is stored on a refused request, and the screen is told both are locked on', async () => {
    const { service, prisma } = setup();
    await expect(put({ accountSecurityInApp: false, inAppLikes: false })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.notificationPreference.update).not.toHaveBeenCalled();
    expect(await service.preferences('u1')).toMatchObject({ accountSecurityInApp: true, accountSecurityEmail: true });
  });

  it('TC_NOTIF_018: sending true is accepted and never written as a column', async () => {
    const { service, prisma } = setup();
    const dto = (await put({ accountSecurityInApp: true, accountSecurityEmail: true, inAppLikes: false })) as UpdateNotificationPreferencesDto;
    await service.updatePreferences('u1', dto);
    const call = prisma.notificationPreference.update.mock.calls.at(-1)![0] as { data: Record<string, unknown> };
    expect(call.data).toEqual({ inAppLikes: false });
  });
});

describe('TC_NOTIF_019: the wallet email is separate from the wallet notification', () => {
  const spend = (service: NotificationsService, n: number) =>
    service.notifyWallet({ userId: 'u1', kind: 'spend', amount: -1, title: 'Credits spent', eventId: `spend-${n}` });
  const topup = (service: NotificationsService, n: number) =>
    service.notifyWallet({ userId: 'u1', kind: 'topup', amount: 5, title: 'Credits added', eventId: `topup-${n}` });

  it('TC_NOTIF_019: with the wallet email on, spending a credit gives the notification AND the email', async () => {
    const { service, queued, notifications } = setup();
    await service.updatePreferences('u1', { emailWalletSpend: true });
    await spend(service, 1);
    expect(notifications.filter((n) => n.type === 'wallet_change')).toHaveLength(1);
    expect(queued).toEqual([expect.objectContaining({ kind: 'wallet', dedupeKey: 'wallet:spend-1' })]);
  });

  it('TC_NOTIF_019: with the wallet email off, only the notification', async () => {
    const { service, queued, notifications } = setup();
    await spend(service, 1);
    await topup(service, 1);
    expect(notifications.filter((n) => n.type === 'wallet_change')).toHaveLength(2);
    expect(queued).toEqual([]);
  });
});
