/// <reference types="jest" />

import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { BadRequestException } from '@nestjs/common';
import { jest } from '@jest/globals';
import { Test, TestingModule } from '@nestjs/testing';

import { AuditService } from '../../../libs/audit/audit.service';
import { NotificationsService } from '../../notification-service/notifications/notifications.service';
import { PrismaModule } from '../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import type { ConnectionListOptions } from './connection-groups.query';
import { RelationshipsService } from './relationships.service';

const databaseUrl = process.env.DATABASE_URL;
const isCi =
  process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true' || process.env.VERCEL === '1';
if (!databaseUrl && isCi) throw new Error('connection group tests require DATABASE_URL.');
const describeDb = databaseUrl ? describe : describe.skip;

/**
 * The Connections tab on the real tables: groups by what the viewer shares,
 * every count is distinct people, and both sorts page without a gap or a repeat.
 * (audit_log is append-only, so the people stay in the test database.)
 */
describeDb('Connections grouped by shared places (real database)', () => {
  let module: TestingModule;
  let prisma: PrismaService;
  let relationships: RelationshipsService;
  const store = new Map<string, string>();
  const redis = {
    get: jest.fn(async (key: string) => store.get(key) ?? null),
    set: jest.fn(async (key: string, value: string) => {
      store.set(key, value);
      return 'OK';
    }),
    del: jest.fn(async (...keys: string[]) => {
      keys.forEach((k) => store.delete(k));
      return keys.length;
    }),
  };
  const write = jest.fn(async (_input: Record<string, unknown>) => ({}));

  const tag = () => randomUUID().slice(0, 8);
  const org = async (name: string) =>
    (await prisma.organization.create({ data: { legalName: name, domain: `${tag()}.example.test`, orgType: 'startup', status: 'approved' } })).id;

  const person = async (fullName?: string) => {
    const t = tag();
    return (
      await prisma.user.create({
        data: {
          fullName: fullName ?? `Grp ${t}`,
          firstName: 'Grp',
          lastName: t,
          username: `gp${t}`,
          email: `grp-${t}@iihub.test`,
          consentAt: new Date(),
          accountState: 'active',
        },
      })
    ).id;
  };
  const studied = (userId: string, institutionName: string, qualificationLevel: string, over: Record<string, unknown> = {}) =>
    prisma.userEducation.create({ data: { userId, institutionName, qualificationLevel, ...over } });
  const worked = (userId: string, organisationName: string, over: Record<string, unknown> = {}) =>
    prisma.userEmployment.create({ data: { userId, organisationName, title: 'Engineer', ...over } });
  const connect = async (a: string, b: string) => {
    const { id } = await relationships.request(a, b);
    await relationships.accept(b, id);
    return id;
  };
  /** Every page of a list, following the cursors. */
  const walk = async (viewer: string, options: Omit<ConnectionListOptions, 'limit' | 'cursor'>, limit: number) => {
    const seen: Array<{ id: string; userId: string; since: Date; name: string; current: Array<boolean | null> }> = [];
    let cursor: string | undefined;
    for (let pages = 0; pages < 50; pages += 1) {
      const page = await relationships.connectionsView(viewer, { ...options, limit, cursor });
      expect(page.items.length).toBeLessThanOrEqual(limit);
      seen.push(
        ...page.items.map((i) => ({ id: i.id, userId: i.user.id, since: i.since, name: i.user.fullName, current: i.shared.map((s) => s.current) })),
      );
      if (!page.nextCursor) return seen;
      cursor = page.nextCursor;
    }
    throw new Error('the cursor never ended');
  };

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [PrismaModule],
      providers: [
        RelationshipsService,
        AuditService,
        { provide: REDIS_CLIENT, useValue: redis },
        { provide: NotificationsService, useValue: { write, writeMany: jest.fn(async () => 0), eventIdFor: (...p: string[]) => p.join('|') } },
      ],
    }).compile();
    prisma = module.get(PrismaService);
    relationships = module.get(RelationshipsService);
  });

  afterAll(async () => {
    await module.close();
  });

  describe('a viewer with a college, a school, a diploma, a current and a previous employer', () => {
    let viewer: string;
    const p: Record<string, string> = {};
    let zoho: string;

    beforeAll(async () => {
      viewer = await person();
      zoho = await org(`Zoho ${tag()}`);
      const otherZoho = await org(`Zoho ${tag()}`);
      await studied(viewer, 'Bishop Heber College', 'bachelor', { startYear: 2021, endYear: 2024 });
      await studied(viewer, "St. Joseph's School", 'school');
      await studied(viewer, 'Govt Polytechnic', 'diploma');
      await worked(viewer, 'Zoho', { organizationId: zoho, startYear: 2024 });
      await worked(viewer, 'TCS', { startYear: 2020, endYear: 2022 });

      for (const key of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'i', 'j', 'pending']) p[key] = await person();
      // a: the same college written differently, and works at the viewer's Zoho now (matched by id, another name).
      await studied(p.a!, '  bishop   HEBER college. ', 'bachelor', { startYear: 2020, endYear: 2023 });
      await worked(p.a!, 'Zoho Corporation', { organizationId: zoho });
      // b: two places at once: the college (a master's) and the school.
      await studied(p.b!, 'Bishop Heber College', 'master');
      await studied(p.b!, 'St Josephs School', 'school'); // "josephs" is not "joseph s": no fuzzy matching
      await studied(p.b!, "St Joseph's School", 'higher_secondary');
      // c: left TCS (an end year), and a company the viewer never had.
      await worked(p.c!, 'tcs', { startYear: 2019, endYear: 2021 });
      await worked(p.c!, 'Infosys');
      // d: an empty profile. e: the college, but not confirmed yet. g: a place only they have.
      await studied(p.e!, 'Bishop Heber College', 'bachelor', { reviewState: 'review' });
      await studied(p.g!, 'MIT', 'master');
      // f: the diploma. i: "Zoho" linked to a different organisation. j: "ZOHO", not linked.
      await studied(p.f!, 'Govt. Polytechnic', 'diploma');
      await worked(p.i!, 'Zoho', { organizationId: otherZoho });
      await worked(p.j!, 'ZOHO');

      for (const key of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'i', 'j']) await connect(viewer, p[key]!);
      // Only accepted connections count: a request still waiting is not one.
      await studied(p.pending!, 'Bishop Heber College', 'bachelor');
      await relationships.request(viewer, p.pending!);
    });

    it('counts every connection once, and each category by distinct people (they overlap)', async () => {
      const summary = await relationships.connectionsSummary(viewer);
      expect(summary.total).toBe(9);
      expect(summary.categories).toEqual({ college: 2, school: 1, work: 3, other_education: 1, none: 4 });
      // a is in college and work, b in college and school: the categories add up to more than the total.
      const sum = Object.values(summary.categories).reduce((x, y) => x + y, 0);
      expect(sum).toBeGreaterThan(summary.total);
    });

    it("groups only by the viewer's own places, named as the viewer wrote them", async () => {
      const { groups } = await relationships.connectionsSummary(viewer);
      const byName = Object.fromEntries(groups.map((g) => [`${g.category}:${g.name}`, g.count]));
      expect(byName).toEqual({
        'college:Bishop Heber College': 2,
        "school:St. Joseph's School": 1,
        'other_education:Govt Polytechnic': 1,
        'work:Zoho': 2,
        'work:TCS': 1,
      });
      expect(groups.find((g) => g.name === 'Zoho')?.group).toBe(`work:id:${zoho}`);
      expect(groups.find((g) => g.name === 'TCS')?.group).toBe('work:name:tcs');
    });

    it('lists each group with its people; work says current or previous', async () => {
      const { groups } = await relationships.connectionsSummary(viewer);
      const group = (name: string) => groups.find((g) => g.name === name)!;

      const college = await walk(viewer, { category: 'college', group: group('Bishop Heber College').group }, 20);
      expect(college.map((r) => r.userId).sort()).toEqual([p.a, p.b].sort());

      const zohoPeople = await walk(viewer, { category: 'work', group: group('Zoho').group }, 20);
      expect(zohoPeople.map((r) => r.userId).sort()).toEqual([p.a, p.j].sort());

      const page = await relationships.connectionsView(viewer, { category: 'work', group: group('TCS').group });
      expect(page.items).toHaveLength(1);
      expect(page.items[0]!.user.id).toBe(p.c);
      expect(page.items[0]!.shared).toEqual([
        { category: 'work', group: 'work:name:tcs', name: 'TCS', current: false, startYear: 2019, endYear: 2021 },
      ]);

      const a = (await walk(viewer, {}, 20)).find((r) => r.userId === p.a)!;
      const shared = (await relationships.connectionsView(viewer, { category: 'work', group: group('Zoho').group })).items.find(
        (i) => i.user.id === p.a,
      )!.shared;
      // a shares two places, so both show on the row; education has no current or previous.
      expect(shared.map((s) => [s.category, s.current])).toEqual([
        ['college', null],
        ['work', true],
      ]);
      expect(a.current).toEqual([null, true]);
    });

    it('keeps people who share nothing (and empty profiles) under Other connections', async () => {
      const none = await walk(viewer, { category: 'none' }, 2);
      expect(none.map((r) => r.userId).sort()).toEqual([p.d, p.e, p.g, p.i].sort());
      const all = await walk(viewer, {}, 4);
      expect(all).toHaveLength(9);
      expect(new Set(all.map((r) => r.id)).size).toBe(9);
      expect(all.map((r) => r.userId)).not.toContain(p.pending);
    });

    it('searches names, usernames, colleges and companies, and counts the matches', async () => {
      const heber = await relationships.connectionsSummary(viewer, 'heber');
      // e's entry is not confirmed, so it does not match a search either.
      expect(heber.total).toBe(2);
      expect(heber.categories.college).toBe(2);
      expect((await walk(viewer, { q: 'infosys' }, 20)).map((r) => r.userId)).toEqual([p.c]);

      const username = (await prisma.user.findUniqueOrThrow({ where: { id: p.f! }, select: { username: true } })).username;
      expect((await walk(viewer, { q: username }, 20)).map((r) => r.userId)).toEqual([p.f]);
      // LIKE wildcards are plain text.
      expect((await relationships.connectionsSummary(viewer, '%')).total).toBe(0);
    });
  });

  describe('paging', () => {
    let viewer: string;
    const names = ['delta', 'Alpha', 'charlie', 'Bravo', 'echo', 'foxtrot', 'golf'];

    beforeAll(async () => {
      viewer = await person();
      const ids: string[] = [];
      for (const name of names) ids.push(await connect(viewer, await person(`${name} ${tag()}`)));
      // Three connections in the same millisecond, apart only in microseconds: no page may skip or repeat one.
      await prisma.$executeRaw`UPDATE user_connections SET updated_at = '2026-01-01T00:00:00.123456Z' WHERE id = ${ids[0]}::uuid`;
      await prisma.$executeRaw`UPDATE user_connections SET updated_at = '2026-01-01T00:00:00.123789Z' WHERE id = ${ids[1]}::uuid`;
      await prisma.$executeRaw`UPDATE user_connections SET updated_at = '2026-01-01T00:00:00.123001Z' WHERE id = ${ids[2]}::uuid`;
    });

    it('pages recently connected first, without a gap or a repeat', async () => {
      const rows = await walk(viewer, { sort: 'recent' }, 2);
      expect(rows).toHaveLength(names.length);
      expect(new Set(rows.map((r) => r.id)).size).toBe(names.length);
      const times = rows.map((r) => new Date(r.since).getTime());
      expect([...times].sort((x, y) => y - x)).toEqual(times);
      expect((await walk(viewer, { sort: 'recent' }, 1)).map((r) => r.id)).toEqual(rows.map((r) => r.id));
    });

    it('pages by name A to Z, ignoring case', async () => {
      const rows = await walk(viewer, { sort: 'name' }, 3);
      expect(rows.map((r) => r.name.split(' ')[0]!.toLowerCase())).toEqual([...names].map((n) => n.toLowerCase()).sort());
    });

    it('refuses a broken cursor, a cursor from the other order, and a group without its category', async () => {
      const first = await relationships.connectionsView(viewer, { sort: 'name', limit: 2 });
      await expect(relationships.connectionsView(viewer, { sort: 'recent', cursor: first.nextCursor! })).rejects.toBeInstanceOf(BadRequestException);
      await expect(relationships.connectionsView(viewer, { cursor: 'bm9wZQ' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(relationships.connectionsView(viewer, { group: 'work:name:tcs' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(relationships.connectionsView(viewer, { category: 'none', group: 'work:name:tcs' })).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });
  });
});
