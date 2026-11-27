import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, expect, it, jest } from '@jest/globals';
import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';

import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { PrismaModule } from '../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { SearchMetricsService } from '../../../libs/metrics/search-metrics.service';
import { OpenSearchClient } from '../../../libs/search/opensearch.client';
import { describeWithDatabaseAndRedis } from '../../../test/support/integration-gates';
import { SearchPrivacyService } from './search-privacy.service';
import { SearchService } from './search.service';

const describeStack = describeWithDatabaseAndRedis('PostgreSQL-only Search');

describeStack('SearchService PostgreSQL-only (real database)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let search: SearchService;

  const tag = randomUUID().replace(/-/g, '').slice(0, 8);
  const createdUserIds: string[] = [];
  const createdPostIds: string[] = [];
  const createdInstIds: string[] = [];
  const store = new Map<string, string>();

  const redis = {
    get: jest.fn(async (key: string) => store.get(key) ?? null),
    set: jest.fn(async (key: string, value: string) => {
      store.set(key, value);
      return 'OK';
    }),
  };

  const mkUser = async (suffix: string, data: Record<string, unknown> = {}) => {
    const u = await prisma.user.create({
      data: {
        fullName: `PG User ${suffix}`,
        firstName: 'PG',
        lastName: suffix,
        username: `pg${tag}${suffix}`.slice(0, 30),
        email: `pg-${tag}-${suffix}@iihub.test`,
        consentAt: new Date(),
        accountType: 'individual',
        accountState: 'active',
        visibility: 'public',
        dateOfBirth: new Date('1995-01-01T00:00:00.000Z'),
        ...data,
      } as any,
    });
    createdUserIds.push(u.id);
    return u;
  };

  const mkPost = async (authorId: string, data: Record<string, unknown> = {}) => {
    const p = await prisma.post.create({
      data: {
        accountType: 'individual',
        accountId: authorId,
        authorId,
        postType: 'ug_stem_project',
        status: 'published',
        publishedAt: new Date(),
        title: `Title ${tag}`,
        body: `Body ${tag}`,
        audience: 'public',
        details: {},
        ...data,
      } as any,
    });
    createdPostIds.push(p.id);
    return p;
  };

  let viewer: any;
  let jose: any;
  let blockedUser: any;
  let privateUser: any;
  let minorUser: any;
  let connectedUser: any;
  let inst: any;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true }), PrismaModule],
      providers: [
        SearchService,
        SearchPrivacyService,
        { provide: REDIS_CLIENT, useValue: redis },
        { provide: SearchMetricsService, useValue: { recordFallback: jest.fn() } },
        { provide: OpenSearchClient, useValue: { isEnabled: () => false } },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();
    prisma = moduleRef.get(PrismaService);
    search = moduleRef.get(SearchService);

    viewer = await mkUser('viewer', { fullName: `Viewer ${tag}`, location: 'Chennai' });
    jose = await mkUser('jose', {
      fullName: `José García ${tag}`,
      verificationBadge: true,
      location: 'Chennai',
    });
    blockedUser = await mkUser('blocked', { fullName: `Blocked ${tag}` });
    privateUser = await mkUser('private', { fullName: `Private ${tag}`, visibility: 'private' });
    minorUser = await mkUser('minor', {
      fullName: `Minor ${tag}`,
      dateOfBirth: new Date('2013-01-01T00:00:00.000Z'),
    });
    connectedUser = await mkUser('conn', { fullName: `Alpha ${tag}`, location: 'Madurai' });

    await prisma.userConnection.create({
      data: { requesterId: viewer.id, addresseeId: blockedUser.id, status: 'blocked' },
    });
    await prisma.userConnection.create({
      data: { requesterId: viewer.id, addresseeId: connectedUser.id, status: 'accepted' },
    });

    inst = await prisma.institution.create({
      data: {
        name: `Inst ${tag}`,
        slug: `inst-${tag}`,
        status: 'approved',
        type: 'college',
        city: 'Chennai',
      } as any,
    });
    createdInstIds.push(inst.institutionId);

    // Posts for body match, stemming, prefix, author match, NDA body exclusion, and institution-only
    await mkPost(jose.id, {
      title: `Autonomous Drone ${tag}`,
      body: `We are building a modular flight controller ${tag}`,
    });
    await mkPost(connectedUser.id, {
      title: `Secret Patent ${tag}`,
      body: `HiddenNDAOnlyToken_${tag}`,
      postType: 'research_paper',
      details: { ip: 'Ready for patent' },
    });
    await mkPost(connectedUser.id, {
      title: `CampusOnly_${tag}`,
      body: `Institution internal note ${tag}`,
      accountType: 'institution',
      accountId: inst.institutionId,
      audience: 'institution',
    });
  });

  afterAll(async () => {
    await prisma.ndaAgreement.deleteMany({ where: { postId: { in: createdPostIds } } });
    await prisma.userConnection.deleteMany({
      where: { OR: [{ requesterId: { in: createdUserIds } }, { addresseeId: { in: createdUserIds } }] },
    });
    await prisma.post.deleteMany({ where: { id: { in: createdPostIds } } });
    await prisma.institution.deleteMany({ where: { institutionId: { in: createdInstIds } } });
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    await app?.close();
  });

  it('matches post body, English stemming, and typeahead prefix', async () => {
    store.clear();
    const stemRes = await search.search(viewer.id, `build ${tag}`, 'posts', {}, undefined, 10);
    expect(stemRes.items.some((p) => p.title === `Autonomous Drone ${tag}`)).toBe(true);

    const prefixRes = await search.search(viewer.id, `buil`, 'posts', {}, undefined, 10);
    expect(prefixRes.items.some((p) => String(p.title).includes(tag))).toBe(true);
  });

  it('matches post author name and accented person names (José ~ jose)', async () => {
    store.clear();
    const authorPosts = await search.search(viewer.id, `garcia ${tag}`, 'posts', {}, undefined, 10);
    expect(authorPosts.items.some((p) => p.title === `Autonomous Drone ${tag}`)).toBe(true);

    const peopleRes = await search.search(viewer.id, `jose garcia ${tag}`, 'people', {}, undefined, 10);
    const hit = peopleRes.items.find((u) => u.id === jose.id);
    expect(hit).toBeDefined();
    expect(hit?.verified).toBe(true);
  });

  it('never matches NDA-gated post body in search_tsv and withholds excerpt for locked viewers while returning it for owner and NDA-approved viewers', async () => {
    store.clear();
    const ndaBodyRes = await search.search(viewer.id, `HiddenNDAOnlyToken_${tag}`, 'posts', {}, undefined, 10);
    expect(ndaBodyRes.items).toHaveLength(0);

    // Locked viewer searches by title: gets the hit with excerpt: null
    const lockedTitleRes = await search.search(viewer.id, `Secret Patent ${tag}`, 'posts', {}, undefined, 10);
    const lockedHit = lockedTitleRes.items.find((p) => p.title === `Secret Patent ${tag}`);
    expect(lockedHit).toBeDefined();
    expect(lockedHit?.excerpt).toBeNull();

    // Owner searches by title: gets the excerpt
    const ownerTitleRes = await search.search(connectedUser.id, `Secret Patent ${tag}`, 'posts', {}, undefined, 10);
    const ownerHit = ownerTitleRes.items.find((p) => p.title === `Secret Patent ${tag}`);
    expect(ownerHit?.excerpt).toContain(`HiddenNDAOnlyToken_${tag}`);

    // Approved NDA viewer searches by title: gets the excerpt
    const gatedPost = await prisma.post.findFirst({ where: { title: `Secret Patent ${tag}` }, select: { id: true } });
    await prisma.ndaAgreement.create({
      data: {
        postId: gatedPost!.id,
        ownerAccountType: 'individual',
        ownerAccountId: connectedUser.id,
        signerId: viewer.id,
        signature: `Viewer ${tag}`,
        status: 'approved',
        decidedBy: connectedUser.id,
        decidedAt: new Date(),
      },
    });
    const approvedRes = await search.search(viewer.id, `Secret Patent ${tag}`, 'posts', {}, undefined, 10);
    const approvedHit = approvedRes.items.find((p) => p.title === `Secret Patent ${tag}`);
    expect(approvedHit?.excerpt).toContain(`HiddenNDAOnlyToken_${tag}`);
  });

  it('enforces blocked, private, minor, and institution-only privacy rules', async () => {
    store.clear();
    const blockedRes = await search.search(viewer.id, `Blocked ${tag}`, 'people', {}, undefined, 10);
    expect(blockedRes.items).toHaveLength(0);

    const privateRes = await search.search(viewer.id, `Private ${tag}`, 'people', {}, undefined, 10);
    expect(privateRes.items.some((u) => u.id === privateUser.id)).toBe(false);

    const signedOutMinor = await search.search(null, `Minor ${tag}`, 'people', {}, undefined, 10);
    expect(signedOutMinor.items).toHaveLength(0);

    const signedInMinor = await search.search(viewer.id, `Minor ${tag}`, 'people', {}, undefined, 10);
    const minorHit = signedInMinor.items.find((u) => u.id === minorUser.id);
    if (minorHit) {
      expect(minorHit.location).toBeNull();
      expect(minorHit.verified).toBe(false);
    }

    const instRes = await search.search(viewer.id, `CampusOnly_${tag}`, 'posts', {}, undefined, 10);
    expect(instRes.items).toHaveLength(0);
  });

  it('walks cursors without gaps or repeats and never returns nextCursor with 0 items', async () => {
    store.clear();
    const p1 = await mkPost(jose.id, { title: `CursorWalk ${tag} One`, body: `CursorWalk ${tag} body` });
    const p2 = await mkPost(jose.id, { title: `CursorWalk ${tag} Two`, body: `CursorWalk ${tag} body` });
    const p3 = await mkPost(jose.id, { title: `CursorWalk ${tag} Three`, body: `CursorWalk ${tag} body` });

    const seen = new Set<string>();
    let cursor: string | undefined;
    for (let i = 0; i < 5; i++) {
      const page = await search.search(viewer.id, `CursorWalk ${tag}`, 'posts', {}, cursor, 2);
      for (const item of page.items) {
        expect(seen.has(String(item.id))).toBe(false);
        seen.add(String(item.id));
      }
      if (!page.nextCursor) break;
      expect(page.items.length).toBeGreaterThan(0);
      cursor = page.nextCursor;
    }
    expect(seen.has(p1.id)).toBe(true);
    expect(seen.has(p2.id)).toBe(true);
    expect(seen.has(p3.id)).toBe(true);
  });
});
