import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { buildTrend, istToday } from '../../organization-service/organisation/org-dashboard.service';
import { DASHBOARD_COALESCE_MS, DASHBOARD_EVENT, DashboardLiveService } from './dashboard-live.service';

type Fn = (...args: any[]) => any;

const ORG = 'a1000000-0000-4000-8000-000000000001';
const INST = 'b1000000-0000-4000-8000-000000000002';

describe('DashboardLiveService', () => {
  const emitLocalToUser = jest.fn<Fn>();
  const orgMember = { findMany: jest.fn<Fn>() };
  const institutionMember = { findMany: jest.fn<Fn>() };
  let service: DashboardLiveService;

  /** Lets the async push (admin lookup, then emit) finish. */
  const settle = async () => {
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
  };

  beforeEach(() => {
    jest.useFakeTimers();
    emitLocalToUser.mockReset();
    orgMember.findMany.mockReset().mockResolvedValue([{ userId: 'admin-1' }]);
    institutionMember.findMany.mockReset().mockResolvedValue([{ userId: 'inst-admin' }]);
    service = new DashboardLiveService(
      { orgMember, institutionMember } as any,
      { emitLocalToUser } as any,
    );
  });

  afterEach(async () => {
    await service.onModuleDestroy();
    jest.useRealTimers();
  });

  it('pushes the first change at once to the account admins, carrying no figures', async () => {
    service.handle(`organization:${ORG}`);
    await settle();

    expect(orgMember.findMany).toHaveBeenCalledWith({
      where: { orgId: ORG, role: 'admin', status: 'active' },
      select: { userId: true },
      take: 10,
    });
    expect(emitLocalToUser).toHaveBeenCalledWith('admin-1', DASHBOARD_EVENT, {
      accountType: 'organization',
      accountId: ORG,
    });
  });

  it('folds a burst into one trailing push per window', async () => {
    for (let i = 0; i < 50; i += 1) service.handle(`organization:${ORG}`);
    await settle();
    expect(emitLocalToUser).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(DASHBOARD_COALESCE_MS);
    await settle();
    expect(emitLocalToUser).toHaveBeenCalledTimes(2);

    // Quiet window: nothing more.
    jest.advanceTimersByTime(DASHBOARD_COALESCE_MS * 3);
    await settle();
    expect(emitLocalToUser).toHaveBeenCalledTimes(2);
  });

  it('keeps accounts independent and looks institutions up in their own table', async () => {
    service.handle(`organization:${ORG}`);
    service.handle(`institution:${INST}`);
    await settle();

    expect(emitLocalToUser).toHaveBeenCalledWith('admin-1', DASHBOARD_EVENT, expect.anything());
    expect(emitLocalToUser).toHaveBeenCalledWith('inst-admin', DASHBOARD_EVENT, {
      accountType: 'institution',
      accountId: INST,
    });
  });

  it('reuses the admin list within the cache window', async () => {
    service.handle(`organization:${ORG}`);
    jest.advanceTimersByTime(DASHBOARD_COALESCE_MS);
    await settle();
    service.handle(`organization:${ORG}`);
    await settle();

    expect(orgMember.findMany).toHaveBeenCalledTimes(1);
  });

  it('ignores anything that is not "<organization|institution>:<uuid>"', async () => {
    for (const bad of [undefined, '', 'individual:' + ORG, 'organization:not-a-uuid', `organization:${ORG};drop`]) {
      service.handle(bad);
    }
    await settle();

    expect(orgMember.findMany).not.toHaveBeenCalled();
    expect(emitLocalToUser).not.toHaveBeenCalled();
  });

  it('a failed admin lookup never throws out of the listener', async () => {
    orgMember.findMany.mockRejectedValue(new Error('db down'));
    service.handle(`organization:${ORG}`);
    await settle();

    expect(emitLocalToUser).not.toHaveBeenCalled();
  });
});

describe('dashboard trend helpers', () => {
  it('istToday is the Indian date, even late in the UTC evening', () => {
    // 20:00 UTC on 9 Nov is 01:30 IST on 10 Nov.
    expect(istToday(new Date('2026-11-09T20:00:00Z')).toISOString()).toBe('2026-11-10T00:00:00.000Z');
    expect(istToday(new Date('2026-11-09T10:00:00Z')).toISOString()).toBe('2026-11-09T00:00:00.000Z');
  });

  it('buildTrend zero-fills missing days, oldest first', () => {
    const since = new Date('2026-11-01T00:00:00Z');
    const trend = buildTrend(
      [
        { day: new Date('2026-11-02T00:00:00Z'), likes: 3, comments: 1, reshares: 0, follows: 2, postsPublished: 1 },
      ],
      since,
      3,
    );

    expect(trend).toEqual([
      { day: '2026-11-01', likes: 0, comments: 0, reshares: 0, follows: 0, posts: 0, applications: 0 },
      { day: '2026-11-02', likes: 3, comments: 1, reshares: 0, follows: 2, posts: 1, applications: 0 },
      { day: '2026-11-03', likes: 0, comments: 0, reshares: 0, follows: 0, posts: 0, applications: 0 },
    ]);
  });
});
