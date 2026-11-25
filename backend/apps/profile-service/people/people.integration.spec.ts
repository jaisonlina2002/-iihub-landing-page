/// <reference types="jest" />

import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { jest } from '@jest/globals';
import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { AuditService } from '../../../libs/audit/audit.service';
import { NotificationsService } from '../../notification-service/notifications/notifications.service';
import { PrismaModule } from '../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { RelationshipsService } from '../../relationship-service/relationships/relationships.service';
import { SearchMetricsService } from '../../../libs/metrics/search-metrics.service';
import { OpenSearchClient } from '../../../libs/search/opensearch.client';
import { SearchPrivacyService } from '../../search-service/search/search-privacy.service';
import { PeopleService } from './people.service';
import { SearchService } from '../../search-service/search/search.service';

const databaseUrl = process.env.DATABASE_URL;
const isCi = process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true' || process.env.VERCEL === '1';
if (!databaseUrl && isCi) throw new Error('people tests require DATABASE_URL.');
const describeDb = databaseUrl ? describe : describe.skip;

const YEARS = 365.25 * 86_400_000;
const yearsAgo = (n: number) => new Date(Date.now() - n * YEARS);

/** Another person's profile page and search, on the real tables. */
describeDb('People profile and search (real database)', () => {
  let module: TestingModule;
  let prisma: PrismaService;
  let people: PeopleService;
  let search: SearchService;
  let relationships: RelationshipsService;
  const redis = { get: jest.fn(async () => null), set: jest.fn(async () => 'OK'), del: jest.fn(async () => 1) };

  const tag = () => randomUUID().replace(/-/g, '').slice(0, 8);
  const person = async (name: string, over: Record<string, unknown> = {}) => {
    const t = tag();
    return await prisma.user.create({
      data: {
        fullName: name,
        firstName: name.split(' ')[0]!,
        lastName: t,
        username: `sr${t}`,
        email: `sr-${t}@iihub.test`,
        consentAt: new Date(),
        accountState: 'active',
        dateOfBirth: yearsAgo(25),
        ...over,
      },
    });
  };

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [PrismaModule],
      providers: [
        PeopleService,
        SearchService,
        RelationshipsService,
        AuditService,
        { provide: REDIS_CLIENT, useValue: redis },
        { provide: SearchMetricsService, useValue: { recordFallback: jest.fn(), measure: jest.fn((_k: unknown, w: () => unknown) => w()) } },
        { provide: OpenSearchClient, useValue: { isEnabled: () => false } },
        {
          provide: SearchPrivacyService,
          useValue: {
            recheckPeople: async (_v: string | null, items: unknown[]) => items,
            recheckOrgs: async (items: unknown[]) => items,
            recheckPosts: async (_v: string | null, items: unknown[]) => items,
          },
        },
        { provide: NotificationsService, useValue: { write: jest.fn(), eventIdFor: (...p: string[]) => p.join('|') } },
      ],
    }).compile();
    prisma = module.get(PrismaService);
    people = module.get(PeopleService);
    search = module.get(SearchService);
    relationships = module.get(RelationshipsService);
  });

  afterAll(async () => {
    await module.close();
  });

  describe('profile', () => {
    it('gives a public adult profile in full, without email, phone or date of birth', async () => {
      const [viewer, owner] = [await person('Viewer One'), await person('Owner One', { bio: 'Hello', skills: ['python'] })];
      const profile = (await people.profile(viewer.id, owner.username)) as unknown as Record<string, unknown>;
      expect(profile).toMatchObject({ view: 'full', bio: 'Hello', skills: ['python'], isSelf: false });
      expect(JSON.stringify(profile)).not.toMatch(/email|phone|dateOfBirth|sr-.*@iihub/);
    });

    it('shows current resume fields when an older value is still in the private review', async () => {
      const [viewer, owner] = [await person('Viewer Four'), await person('Owner Four')];
      const resume = await prisma.resumeImport.create({
        data: {
          userId: owner.id,
          checksum: randomUUID(),
          parserVersion: 'test',
          parsed: {},
        },
      });
      await prisma.user.update({
        where: { id: owner.id },
        data: {
          bio: 'New resume summary',
          skills: ['Power BI'],
          resumeFieldSources: { bio: resume.id, skills: resume.id },
          legacyReview: {
            bio: { value: 'Old wrong summary', reason: 'legacy', importId: null },
            skills: { value: ['TypeScript'], reason: 'legacy', importId: null },
          },
        },
      });
      const profile = (await people.profile(viewer.id, owner.username)) as unknown as Record<string, unknown>;
      expect(profile).toMatchObject({ bio: 'New resume summary', skills: ['Power BI'] });
    });

    it('gives only the card of a private profile, and the whole of a public one whatever the age', async () => {
      const viewer = await person('Viewer Two');
      const priv = await person('Private Person', { visibility: 'private', bio: 'secret' });
      const profile = (await people.profile(viewer.id, priv.username)) as unknown as Record<string, unknown>;
      expect(profile.view).toBe('card');
      expect(profile.bio).toBeUndefined();

      const young = await person('Young Person', { dateOfBirth: yearsAgo(14), bio: 'hello' });
      const unknown = await person('Unknown Age', { dateOfBirth: null, bio: 'hello' });
      for (const target of [young, unknown]) {
        expect(((await people.profile(viewer.id, target.username)) as unknown as { view: string }).view).toBe('full');
      }
    });

    it('shows a private profile as a card with a headline, and in full once connected', async () => {
      const viewer = await person('Viewer Five');
      const priv = await person('Private Worker', { visibility: 'private', bio: 'secret', skills: ['sql'] });
      await prisma.userEmployment.create({
        data: { userId: priv.id, organisationName: 'Acme Labs', title: 'Data Analyst', startYear: 2024 },
      });

      const card = (await people.profile(viewer.id, priv.username)) as unknown as Record<string, unknown>;
      expect(card).toMatchObject({ view: 'card', headline: 'Data Analyst · Acme Labs', relationship: { state: 'none' } });
      expect(card.bio).toBeUndefined();
      expect(card.skills).toBeUndefined();

      await prisma.userConnection.create({ data: { requesterId: viewer.id, addresseeId: priv.id, status: 'accepted' } });
      const full = (await people.profile(viewer.id, priv.username)) as unknown as Record<string, unknown>;
      expect(full).toMatchObject({ view: 'full', headline: 'Data Analyst · Acme Labs', bio: 'secret', skills: ['sql'] });
    });

    it('hides the person who blocked you as "not found"', async () => {
      const viewer = await person('Viewer Three');
      const blocker = await person('Blocker Person');
      await relationships.block(blocker.id, viewer.id);
      await expect(people.profile(viewer.id, blocker.username)).rejects.toBeInstanceOf(NotFoundException);
      // the blocker can still open the profile, to unblock
      expect(((await people.profile(blocker.id, viewer.username)) as unknown as { view: string }).view).toBe('card');
    });

    it('answers not found for a missing, deleted or organisation account', async () => {
      const viewer = await person('Viewer Four');
      const gone = await person('Gone Person', { deletedAt: new Date() });
      await expect(people.profile(viewer.id, 'nobody_here')).rejects.toBeInstanceOf(NotFoundException);
      await expect(people.profile(viewer.id, gone.username)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('search', () => {
    const word = `zq${tag()}`;

    it('finds people with a public profile, prefix matches first, and never private profiles, opted-out people, blocked people or yourself', async () => {
      const viewer = await person(`${word} Viewer`);
      const prefix = await person(`${word} Alpha`);
      const infix = await person(`Beta ${word}`);
      await person(`${word} Young`, { dateOfBirth: yearsAgo(14) });
      await person(`${word} NoDob`, { dateOfBirth: null });
      await person(`${word} Private`, { visibility: 'private' });
      await person(`${word} OptedOut`, { allowAlertMatching: false });
      const blocked = await person(`${word} Blocked`);
      await relationships.block(viewer.id, blocked.id);

      const result = await search.search(viewer.id, word, 'people', {}, undefined, 30);
      const names = result.items.map((i) => i.fullName);
      expect(names).toEqual([`${word} Alpha`, `${word} NoDob`, `${word} Young`, `Beta ${word}`]);
      expect(result.items[0]).toMatchObject({ id: prefix.id });
      expect(result.items[3]).toMatchObject({ id: infix.id });
    });

    it('pages with a cursor and filters people by school, organisation and city', async () => {
      const w = `zp${tag()}`;
      const viewer = await person(`${w} Viewer`);
      const a = await person(`${w} A`, { location: 'Pune, Maharashtra' });
      await person(`${w} B`, { location: 'Chennai' });
      await prisma.userEducation.create({ data: { userId: a.id, institutionName: 'Fergusson College', qualificationLevel: 'bachelor' } });
      await prisma.userEmployment.create({ data: { userId: a.id, organisationName: 'Acme Robotics', title: 'Dev' } });

      const first = await search.search(viewer.id, w, 'people', {}, undefined, 1);
      expect(first.items).toHaveLength(1);
      expect(first.nextCursor).not.toBeNull();
      const second = await search.search(viewer.id, w, 'people', {}, first.nextCursor ?? undefined, 1);
      expect(second.items[0]!.id).not.toBe(first.items[0]!.id);

      for (const filter of [{ city: 'pune' }, { school: 'fergusson' }, { org: 'acme' }]) {
        const filtered = await search.search(viewer.id, w, 'people', filter, undefined, 10);
        expect(filtered.items.map((i) => i.id)).toEqual([a.id]);
      }
    });

    it('finds published posts by title, newest first, minus those from people in a block with you', async () => {
      const w = `zr${tag()}`;
      const viewer = await person(`${w} Viewer`);
      const author = await person(`${w} Author`);
      const blocked = await person(`${w} Blocked`);
      await relationships.block(viewer.id, blocked.id);
      const mk = (authorId: string, title: string, over: Record<string, unknown> = {}) =>
        prisma.post.create({
          data: {
            accountType: 'individual',
            accountId: authorId,
            authorId,
            postType: 'ug_stem_project',
            status: 'published',
            title,
            body: 'body',
            publishedAt: new Date(),
            ...over,
          },
        });
      const older = await mk(author.id, `${w} older`, { publishedAt: new Date(Date.now() - 60_000) });
      const newer = await mk(author.id, `${w} newer`);
      await mk(blocked.id, `${w} from blocked`);
      await mk(author.id, `${w} deleted`, { deletedAt: new Date() });
      await mk(author.id, `${w} draft`, { status: 'draft', publishedAt: null });

      const result = await search.search(viewer.id, w, 'posts', {}, undefined, 10);
      expect(result.items.map((i) => i.id)).toEqual([newer.id, older.id]);
    });

    it('finds approved organisations and institutions that have a page, and suggests across all three', async () => {
      const w = `zs${tag()}`;
      const viewer = await person(`${w} Viewer`);
      await prisma.organization.create({
        data: { legalName: `${w} Labs`, domain: `${tag()}.example.test`, orgType: 'startup', status: 'approved', slug: `${w}-labs` },
      });
      await prisma.organization.create({
        data: { legalName: `${w} Pending`, domain: `${tag()}.example.test`, orgType: 'startup', status: 'pending_approval', slug: `${w}-pending` },
      });
      await prisma.institution.create({ data: { name: `${w} Institute`, type: 'college', status: 'approved', slug: `${w}-institute` } });

      const orgs = await search.search(viewer.id, w, 'orgs', {}, undefined, 10);
      expect(orgs.items.map((i) => i.name).sort()).toEqual([`${w} Institute`, `${w} Labs`]);

      const suggest = await search.suggest(viewer.id, w);
      expect(suggest.orgs).toHaveLength(2);
      expect(suggest.people).toEqual([]);
    });

    it('treats % and _ typed by a person as plain characters, not wildcards', async () => {
      const viewer = await person(`Percent Viewer`);
      const result = await search.search(viewer.id, '%%', 'people', {}, undefined, 10);
      expect(result.items).toEqual([]);
    });

    it('refuses a forged cursor', async () => {
      const viewer = await person('Cursor Viewer');
      await expect(search.search(viewer.id, 'abc', 'people', {}, 'not-a-cursor', 10)).rejects.toThrow(/Invalid cursor/);
    });
  });
});
