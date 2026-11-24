import { describe, expect, it } from '@jest/globals';

import { ACTIVITY_DEFAULT_LIMIT, ACTIVITY_MAX_LIMIT, ActivityService, clampActivityLimit } from './activity.service';

/** A stand-in for Prisma that records what the service asked and returns canned rows. */
function fakePrisma(rows: unknown[]) {
  const calls: unknown[][] = [];
  const prisma = {
    // The viewer's institution scope (post-visibility): none, so every post read here is public.
    institutionAssociation: { findMany: async () => [] }, institutionMember: { findMany: async () => [] },
    $queryRaw: async (...args: unknown[]) => {
      calls.push(args);
      return rows;
    },
  };
  return { prisma, calls };
}

describe('activity: the signed-in person\'s own log', () => {
  it('keeps the page size between 1 and 50, with 20 when none is given', () => {
    expect(clampActivityLimit(undefined)).toBe(ACTIVITY_DEFAULT_LIMIT);
    expect(clampActivityLimit(0)).toBe(1);
    expect(clampActivityLimit(-5)).toBe(1);
    expect(clampActivityLimit(10_000)).toBe(ACTIVITY_MAX_LIMIT);
    expect(clampActivityLimit(7.9)).toBe(7);
    expect(clampActivityLimit(Number.NaN)).toBe(ACTIVITY_DEFAULT_LIMIT);
  });

  it('reads only the given user, with every source limited, and maps the rows', async () => {
    const at = new Date('2026-11-02T08:00:00Z');
    const { prisma, calls } = fakePrisma([
      { kind: 'published', post_id: 'p1', title: 'Rover', post_type: 'ug_stem_project', at },
      { kind: 'liked', post_id: 'p2', title: null, post_type: 'hackathon', at },
    ]);

    const result = await new ActivityService(prisma as never).recent('user-1', 500);

    expect(result.items).toEqual([
      { kind: 'published', postId: 'p1', title: 'Rover', postType: 'ug_stem_project', at },
      { kind: 'liked', postId: 'p2', title: null, postType: 'hackathon', at },
    ]);

    // One query. Its values are the user id (once per source) and the clamped limit
    // (once per source and once for the merge); nothing else a caller could steer.
    expect(calls).toHaveLength(1);
    const [strings, ...values] = calls[0] as [string[], ...unknown[]];
    const sql = strings.join('?');
    expect(values.filter((v) => v === 'user-1')).toHaveLength(4);
    expect(values.filter((v) => v === ACTIVITY_MAX_LIMIT)).toHaveLength(5);
    // Plus the visibility rule (post-visibility.ts) on the three sources that can be
    // someone else's post; with no institution in scope it is "public only", fixed SQL.
    const rules = values.filter((v) => typeof v === 'object' && v !== null) as { strings: string[] }[];
    expect(rules).toHaveLength(3);
    for (const rule of rules) expect(rule.strings.join('?')).toBe("p.audience = 'public'");
    expect(values).toHaveLength(12);
    // Every source hides what the person could no longer open, and each is ordered by time.
    expect(sql.match(/p\.status = 'published' AND p\.deleted_at IS NULL/g)).toHaveLength(4);
    expect(sql).toContain('c.deleted_at IS NULL');
    expect(sql.match(/LIMIT/g)).toHaveLength(5);
  });

  it('lists only the published posts of the given person for the resume', async () => {
    const at = new Date('2026-11-01T08:00:00Z');
    const asked: unknown[] = [];
    const prisma = {
    // The viewer's institution scope (post-visibility): none, so every post read here is public.
    institutionAssociation: { findMany: async () => [] }, institutionMember: { findMany: async () => [] },
      post: {
        findMany: async (args: unknown) => {
          asked.push(args);
          return [{ id: 'p1', title: 'Rover', postType: 'thesis', publishedAt: at, body: 'A rover that reads soil.', details: { domain: 'Agriculture', tags: ['x'], nested: { a: 1 } } }];
        },
      },
    };
    const result = await new ActivityService(prisma as never).published('user-1', 5);
    // The description and the plain-text fields come along; anything that is not text is left out.
    expect(result.items).toEqual([
      { kind: 'published', postId: 'p1', title: 'Rover', postType: 'thesis', at, excerpt: 'A rover that reads soil.', details: { domain: 'Agriculture' } },
    ]);
    expect(asked[0]).toMatchObject({ where: { authorId: 'user-1', status: 'published', deletedAt: null }, take: 5 });
  });

  it('returns an empty list for a person with no activity', async () => {
    const { prisma } = fakePrisma([]);
    expect(await new ActivityService(prisma as never).recent('user-2')).toEqual({ items: [] });
  });
});
