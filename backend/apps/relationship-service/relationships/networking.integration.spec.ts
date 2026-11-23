/// <reference types="jest" />

import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { jest } from '@jest/globals';
import { Test, TestingModule } from '@nestjs/testing';

import { AuditService } from '../../../libs/audit/audit.service';
import { NotificationsService } from '../../notification-service/notifications/notifications.service';
import { PrismaModule } from '../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { OrgFollowService } from './org-follow.service';
import { FOLLOWER_PAGE, OrgPostFanoutService } from './org-post-fanout.service';
import { RelationshipsService } from './relationships.service';

const databaseUrl = process.env.DATABASE_URL;
const isCi =
  process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true' || process.env.VERCEL === '1';
if (!databaseUrl && isCi) throw new Error('networking tests require DATABASE_URL.');
const describeDb = databaseUrl ? describe : describe.skip;

const YEARS = 365.25 * 86_400_000;
const yearsAgo = (n: number) => new Date(Date.now() - n * YEARS);

/**
 * People you may know, blocked people, who may follow, and an organisation's
 * post reaching its followers, on the real tables and indexes. Redis and the
 * notification writer are stand-ins so what was asked of them can be read back.
 * (audit_log is append-only, so the people stay in the test database.)
 */
describeDb('Networking (real database)', () => {
  let module: TestingModule;
  let prisma: PrismaService;
  let relationships: RelationshipsService;
  let follows: OrgFollowService;
  let fanout: OrgPostFanoutService;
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
  const writeMany = jest.fn(async (inputs: Array<Record<string, unknown>>) => {
    let count = 0;
    for (const input of inputs) {
      const res = await write(input);
      if (res !== null) count += 1;
    }
    return count;
  });

  const tag = () => randomUUID().slice(0, 8);
  const school = async () =>
    (await prisma.institution.create({ data: { name: `School ${tag()}`, type: 'college', status: 'approved' } })).institutionId;
  const org = async (name = `Org ${tag()}`) =>
    (await prisma.organization.create({ data: { legalName: name, domain: `${tag()}.example.test`, orgType: 'startup', status: 'approved' } })).id;

  const person = async (over: Record<string, unknown> = {}) => {
    const t = tag();
    return (
      await prisma.user.create({
        data: {
          fullName: `Net ${t}`,
          firstName: 'Net',
          lastName: t,
          username: `nt${t}`,
          email: `net-${t}@iihub.test`,
          consentAt: new Date(),
          accountState: 'active',
          location: 'Chennai, Tamil Nadu',
          dateOfBirth: yearsAgo(25),
          ...over,
        },
      })
    ).id;
  };
  const workedAt = (userId: string, organizationId: string) =>
    prisma.userEmployment.create({ data: { userId, organisationName: 'O', title: 'Engineer', organizationId } });
  const connect = async (a: string, b: string) => {
    const { id } = await relationships.request(a, b);
    await relationships.accept(b, id);
  };
  const ids = async (viewer: string) => (await relationships.suggestions(viewer)).items.map((i) => i.user.id);

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [PrismaModule],
      providers: [
        RelationshipsService,
        OrgFollowService,
        OrgPostFanoutService,
        AuditService,
        { provide: REDIS_CLIENT, useValue: redis },
        { provide: NotificationsService, useValue: { write, writeMany, eventIdFor: (...p: string[]) => p.join('|') } },
      ],
    }).compile();
    prisma = module.get(PrismaService);
    relationships = module.get(RelationshipsService);
    follows = module.get(OrgFollowService);
    fanout = module.get(OrgPostFanoutService);
  });

  afterAll(async () => {
    await module.close();
  });

  beforeEach(() => {
    store.clear();
    [redis.get, redis.set, redis.del, write].forEach((fn) => fn.mockClear());
  });

  describe('people you may know', () => {
    it('ranks by shared college (300), organisation (200), mutual connection (50) and city (20), and leaves out everyone who must not appear', async () => {
      const [s, o] = [await school(), await org()];
      const viewer = await person({ institutionId: s });
      await workedAt(viewer, o);

      const both = await person({ institutionId: s }); // school + org + city = 520
      await workedAt(both, o);
      const schoolCity = await person({ institutionId: s }); // school + city = 320
      const schoolOther = await person({ institutionId: s, location: 'Pune, Maharashtra' }); // school = 300
      const orgOnly = await person({ location: 'Pune' }); // org = 200
      await workedAt(orgOnly, o);
      const friend = await person();
      await connect(viewer, friend);
      const mutual = await person({ location: 'Pune' }); // mutual = 50
      await connect(friend, mutual);

      // None of these may appear.
      const cityOnly = await person(); // a city alone is no reason
      const alreadyConnected = await person({ institutionId: s });
      await connect(viewer, alreadyConnected);
      const requested = await person({ institutionId: s });
      await relationships.request(viewer, requested);
      const blocked = await person({ institutionId: s });
      await relationships.block(viewer, blocked);
      const blockedBy = await person({ institutionId: s });
      await relationships.block(blockedBy, viewer);
      const privateProfile = await person({ institutionId: s, visibility: 'private' });
      const optedOut = await person({ institutionId: s, allowAlertMatching: false });
      const orgAccount = await person({ institutionId: s, accountType: 'organization' });
      const gone = await person({ institutionId: s, accountState: 'deleted' });
      void [cityOnly, privateProfile, optedOut, orgAccount, gone];

      const result = await relationships.suggestions(viewer);
      expect(result.items.map((i) => i.user.id)).toEqual([both, schoolCity, schoolOther, orgOnly, mutual]);
      expect(result.items[0]!.reasons).toEqual(['school', 'org', 'city']);
      expect(result.items[2]!.reasons).toEqual(['school']);
      expect(result.items[4]!.reasons).toEqual(['mutual']);

      const listed = new Set(result.items.map((i) => i.user.id));
      for (const out of [cityOnly, alreadyConnected, requested, blocked, blockedBy, privateProfile, optedOut, orgAccount, gone, friend, viewer]) {
        expect(listed.has(out)).toBe(false);
      }
    });

    it('treats every age the same, and gives nothing to an organisation account', async () => {
      const s = await school();
      const peer = await person({ institutionId: s });
      const young = await person({ institutionId: s, dateOfBirth: yearsAgo(16) });
      const unknown = await person({ institutionId: s, dateOfBirth: null });
      const orgAccount = await person({ accountType: 'organization' });

      expect((await relationships.suggestions(young)).items.map((i) => i.user.id)).toEqual(expect.arrayContaining([peer, unknown]));
      expect((await relationships.suggestions(unknown)).items.map((i) => i.user.id)).toContain(young);
      expect(await relationships.suggestions(orgAccount)).toEqual({ items: [], reason: 'unavailable' });
    });

    it('returns at most 10', async () => {
      const s = await school();
      const viewer = await person({ institutionId: s });
      for (let i = 0; i < 12; i += 1) await person({ institutionId: s });
      expect(await ids(viewer)).toHaveLength(10);
    });

    it('is kept for a while, and forgotten as soon as a connection changes', async () => {
      const s = await school();
      const viewer = await person({ institutionId: s });
      const other = await person({ institutionId: s });

      expect(await ids(viewer)).toEqual([other]);
      expect(redis.set).toHaveBeenCalledWith(`suggestions:${viewer}`, expect.any(String), 'EX', 600);

      // a person added afterwards is not seen until the cache is dropped...
      const late = await person({ institutionId: s });
      expect(await ids(viewer)).toEqual([other]);
      expect(late).toBeDefined();

      // ...and asking someone to connect drops it, so they leave the list at once
      await relationships.request(viewer, other);
      expect(redis.del).toHaveBeenCalledWith(`suggestions:${viewer}`, `suggestions:${other}`);
      expect(await ids(viewer)).toEqual([late]);
    });
  });

  describe('blocked people', () => {
    it('lists them newest first, and unblocking removes them from the list', async () => {
      const [me, a, b] = [await person(), await person(), await person()];
      await relationships.block(me, a);
      await relationships.block(me, b);

      const first = await relationships.blocked(me, undefined, 1);
      expect(first.items).toHaveLength(1);
      expect(first.nextCursor).not.toBeNull();
      const all = await relationships.blocked(me);
      expect(all.items.map((i) => i.user.id).sort()).toEqual([a, b].sort());

      await relationships.unblock(me, a);
      expect((await relationships.blocked(me)).items.map((i) => i.user.id)).toEqual([b]);
      // the person who was blocked sees nothing
      expect((await relationships.blocked(b)).items).toHaveLength(0);
    });
  });

  describe('statuses for many people at once (the feed)', () => {
    it('answers each person as status() does, in one read, and never reveals a block by them', async () => {
      const [me, friend, asked, asking, blocker, stranger] = await Promise.all([1, 2, 3, 4, 5, 6].map(() => person()));
      await connect(me, friend);
      await relationships.request(me, asked);
      await relationships.request(asking, me);
      await relationships.block(blocker, me);

      const all = await relationships.statuses(me, [friend, asked, asking, blocker, stranger, me, friend]);
      expect(all[friend]!.state).toBe('connected');
      expect(all[asked]!.state).toBe('outgoing');
      expect(all[asking]!.state).toBe('incoming');
      expect(all[blocker]!.state).toBe('none');
      expect(all[stranger]!.state).toBe('none');
      expect(all[me]!.state).toBe('self');
      expect(Object.keys(all)).toHaveLength(6);
      for (const id of [friend, asked, asking, blocker, stranger]) {
        expect(all[id]).toEqual(await relationships.status(me, id));
      }
    });
  });

  describe('an answer that arrives after the request changed', () => {
    // The row is read before the transaction; these replay that read as it was
    // (still pending) after a block or withdrawal has already landed.
    const stale = async (id: string) => {
      const before = await prisma.userConnection.findUniqueOrThrow({ where: { id } });
      return () => jest.spyOn(prisma.userConnection, 'findUnique').mockResolvedValueOnce(before as never);
    };

    it('a late Accept never turns a block into a connection', async () => {
      const [a, b] = [await person(), await person()];
      const { id } = await relationships.request(a, b);
      const replay = await stale(id);
      await relationships.block(a, b);

      replay();
      await expect(relationships.accept(b, id)).rejects.toThrow('This request is no longer pending');
      const row = await prisma.userConnection.findUniqueOrThrow({ where: { id } });
      expect(row.status).toBe('blocked');
      expect(row.requesterId).toBe(a);
      expect(write).not.toHaveBeenCalledWith(expect.objectContaining({ userId: a, type: 'connection_accepted' }));
    });

    it('a late Decline or Withdraw changes nothing once the other side answered', async () => {
      const [a, b] = [await person(), await person()];
      const { id } = await relationships.request(a, b);
      const replay = await stale(id);
      await relationships.accept(b, id);

      replay();
      await expect(relationships.decline(b, id)).rejects.toThrow('This request is no longer pending');
      replay();
      await expect(relationships.withdraw(a, id)).rejects.toThrow('This request is no longer pending');
      expect((await prisma.userConnection.findUniqueOrThrow({ where: { id } })).status).toBe('accepted');
    });
  });

  describe('following an organisation', () => {
    it('says whether the caller follows, and whether they may follow at all', async () => {
      const [o, individual, orgAccount] = [await org(), await person(), await person({ accountType: 'organization' })];
      expect(await follows.isFollowing(individual, o)).toEqual({ following: false, canFollow: true });
      await follows.follow(individual, o);
      expect(await follows.isFollowing(individual, o)).toEqual({ following: true, canFollow: true });
      expect(await follows.isFollowing(orgAccount, o)).toEqual({ following: false, canFollow: false });
    });
  });

  describe('an organisation publishing a post', () => {
    const publish = async (authorId: string, orgId: string, over: Record<string, unknown> = {}) =>
      (
        await prisma.post.create({
          data: {
            authorId,
            accountType: 'organization',
            accountId: orgId,
            postType: 'hackathon',
            status: 'published',
            title: 'Open call for builders',
            body: 'Join us.',
            publishedAt: new Date(),
            ...over,
          },
          select: { id: true },
        })
      ).id;

    it('tells each follower once, in the organisation\'s own name, and never the admin who wrote it', async () => {
      const o = await org('Acme Labs');
      const admin = await person({ accountType: 'organization' });
      const [f1, f2, stranger] = [await person(), await person(), await person()];
      for (const f of [f1, f2, admin]) await follows.follow(f, o).catch(() => prisma.orgFollow.create({ data: { userId: f, orgId: o } }));
      void stranger;
      const postId = await publish(admin, o);

      await expect(fanout.run(postId)).resolves.toBe(2);
      expect(write).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: f1,
          type: 'post_published',
          title: 'Acme Labs shared a new post',
          body: 'Open call for builders',
          entityType: 'post',
          entityId: postId,
          eventId: `post_published|${postId}|${f1}`,
        }),
      );
      const told = write.mock.calls.map((c) => (c[0] as { userId: string }).userId);
      expect(told.sort()).toEqual([f1, f2].sort());
      expect(told).not.toContain(admin);
      expect(told).not.toContain(stranger);
      // no named person behind it: the organisation is speaking
      expect(write.mock.calls[0]![0]).not.toHaveProperty('actorId');
    });

    it('does nothing for a personal post, a draft, or an organisation that is not approved', async () => {
      const [o, pending] = [await org(), (await prisma.organization.create({ data: { legalName: `Pending ${tag()}`, domain: `${tag()}.example.test`, orgType: 'startup', status: 'pending_approval' } })).id];
      const author = await person();
      const follower = await person();
      await prisma.orgFollow.create({ data: { userId: follower, orgId: o } });
      await prisma.orgFollow.create({ data: { userId: follower, orgId: pending } });

      const personal = (await prisma.post.create({ data: { authorId: author, accountType: 'individual', accountId: author, postType: 'hackathon', status: 'published', title: 'Mine', publishedAt: new Date() }, select: { id: true } })).id;
      const draft = await publish(author, o, { status: 'draft', publishedAt: null });
      const unapproved = await publish(author, pending);

      for (const id of [personal, draft, unapproved]) expect(await fanout.run(id)).toBe(0);
      expect(write).not.toHaveBeenCalled();
    });

    it('pages through more followers than one read returns', async () => {
      expect(FOLLOWER_PAGE).toBeGreaterThan(0);
      const o = await org();
      const admin = await person({ accountType: 'organization' });
      const followers = await Promise.all(Array.from({ length: 5 }, () => person()));
      await prisma.orgFollow.createMany({ data: followers.map((userId) => ({ userId, orgId: o })) });
      const postId = await publish(admin, o);

      await expect(fanout.run(postId)).resolves.toBe(5);
    });
  });
});
