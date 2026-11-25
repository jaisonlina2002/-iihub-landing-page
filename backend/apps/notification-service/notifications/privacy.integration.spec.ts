/// <reference types="jest" />

import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { jest } from '@jest/globals';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';

import { AlertMatcherService } from '../alerts/alert-matcher.service';
import { AlertsService } from '../alerts/alerts.service';
import { AuditService } from '../../../libs/audit/audit.service';
import { DigestService } from '../../../libs/mail/digest.service';
import { EmailOutboxService } from '../../../libs/mail/email-outbox.service';
import { MailService } from '../../../libs/mail/mail.service';
import { SearchMetricsService } from '../../../libs/metrics/search-metrics.service';
import { OpenSearchClient } from '../../../libs/search/opensearch.client';
import { SearchPrivacyService } from '../../search-service/search/search-privacy.service';
import { SearchService } from '../../search-service/search/search.service';
import { PrismaModule } from '../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { EngagementService } from '../../feed-service/posts/engagement.service';
import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { RelationshipsService } from '../../relationship-service/relationships/relationships.service';
import { NotificationCacheService } from './notification-cache.service';
import { NotificationType } from './notification-types';
import { NotificationsGateway } from './notifications.gateway';
import { NotificationsService } from './notifications.service';

import { notificationsTable } from '../../../test/support/notifications-table';
import { NotificationStore } from './notification.store';
const databaseUrl = process.env.DATABASE_URL;
const isCi = process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true' || process.env.VERCEL === '1';
if (!databaseUrl && isCi) throw new Error('privacy tests require DATABASE_URL.');
const describeDb = databaseUrl ? describe : describe.skip;

const YEARS = 365.25 * 86_400_000;
const CARD_FIELDS = ['avatarUrl', 'fullName', 'id', 'username'];

/**
 * No private data leaks through the notification module (docs/legal/india-privacy-baseline.md:
 * use only the data a feature needs, and for another person only what they made public).
 * Real services on the real tables; Redis, the socket server and the mail provider are
 * stand-ins whose calls are read back. Every person here is created by the test with a unique
 * tag, and every assertion is scoped to them.
 */
describeDb('Notification privacy (real database)', () => {
  jest.setTimeout(90_000);
  let module: TestingModule;
  let prisma: PrismaService;
  let notes: ReturnType<typeof notificationsTable>;
  let notifications: NotificationsService;
  let engagement: EngagementService;
  let relationships: RelationshipsService;
  let search: SearchService;
  let alerts: AlertsService;
  let matcher: AlertMatcherService;
  let digest: DigestService;
  let outbox: EmailOutboxService;
  const emitToUser = jest.fn((_userId: string, _payload: unknown) => undefined);
  const send = jest.fn(async (_message: Record<string, unknown>) => undefined);
  const store = new Map<string, string>();
  const redis = {
    get: jest.fn(async (key: string) => store.get(key) ?? null),
    set: jest.fn(async (key: string, value: string) => (store.set(key, value), 'OK')),
    del: jest.fn(async (...keys: string[]) => (keys.forEach((k) => store.delete(k)), keys.length)),
  };

  const tag = () => randomUUID().replace(/-/g, '').slice(0, 8);
  /** Every person carries an email, a phone and a date of birth that must never surface. */
  const person = async (over: Record<string, unknown> = {}) => {
    const t = tag();
    return prisma.user.create({
      data: {
        fullName: `Pv ${t}`,
        firstName: 'Pv',
        lastName: t,
        username: `pv${t}`,
        email: `secret-${t}@iihub.test`,
        phone: `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`,
        consentAt: new Date(),
        accountState: 'active',
        dateOfBirth: new Date(Date.now() - 25 * YEARS),
        location: 'Trichy, Tamil Nadu',
        ...over,
      },
    });
  };
  const publish = (authorId: string, over: Record<string, unknown> = {}) =>
    prisma.post.create({
      data: {
        authorId,
        accountType: 'individual',
        accountId: authorId,
        postType: 'hackathon',
        status: 'published',
        title: `Post ${tag()}`,
        body: 'Build a solar powered controller.',
        publishedAt: new Date(),
        ...over,
      },
    });
  const noPrivateValues = (json: unknown, who: { email: string; phone: string | null }[]) => {
    const text = JSON.stringify(json);
    for (const u of who) {
      expect(text).not.toContain(u.email);
      if (u.phone) expect(text).not.toContain(u.phone);
    }
    expect(text).not.toMatch(/dateOfBirth|date_of_birth|passwordHash|"email"|"phone"/);
  };

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [PrismaModule],
      providers: [
        EngagementService,
        RelationshipsService,
        SearchService,
        { provide: OpenSearchClient, useValue: { isEnabled: () => false } },
        { provide: SearchMetricsService, useValue: { recordFallback: jest.fn(), measure: jest.fn((_k: unknown, w: () => unknown) => w()) } },
        {
          provide: SearchPrivacyService,
          useValue: {
            recheckPeople: async (_v: string | null, items: unknown[]) => items,
            recheckOrgs: async (items: unknown[]) => items,
            recheckPosts: async (_v: string | null, items: unknown[]) => items,
          },
        },
        AlertsService,
        AlertMatcherService,
        NotificationsService,
        NotificationStore,
        DigestService,
        EmailOutboxService,
        AuditService,
        { provide: ConfigService, useValue: { get: (key: string, fallback?: string) => ({ JWT_SECRET: 'test-secret', WEB_APP_URL: 'https://app.test' }[key] ?? fallback) } },
        { provide: MailService, useValue: { isConfigured: () => true, send: (m: Record<string, unknown>) => send(m) } },
        { provide: REDIS_CLIENT, useValue: redis },
        { provide: NotificationCacheService, useValue: { adjustUnread: async () => 1, setLatest: async () => undefined, refreshUnreadCount: async () => 0 } },
        { provide: NotificationsGateway, useValue: { emitToUser } },
      ],
    }).compile();
    prisma = module.get(PrismaService);
    notes = notificationsTable(module.get(NotificationStore, { strict: false }));
    notifications = module.get(NotificationsService);
    engagement = module.get(EngagementService);
    relationships = module.get(RelationshipsService);
    search = module.get(SearchService);
    alerts = module.get(AlertsService);
    matcher = module.get(AlertMatcherService);
    digest = module.get(DigestService);
    outbox = module.get(EmailOutboxService);
  });

  afterAll(async () => {
    await module.close();
  });

  beforeEach(() => {
    store.clear();
    emitToUser.mockClear();
    send.mockClear();
  });

  describe('people fields in a notification are card-only', () => {
    it('a like, a comment and a connection request show the person as id, fullName, username and avatarUrl, and nothing else', async () => {
      const author = await person();
      const actor = await person();
      const post = await publish(author.id);

      await engagement.setLike(actor.id, post.id, true);
      await engagement.addComment(actor.id, post.id, 'Nice work');
      await relationships.request(actor.id, author.id);
      // The connection notification is written in the background; yield until it lands (bounded, no sleeps).
      for (let i = 0; i < 500 && (await notes.count({ where: { userId: author.id, type: 'connection_request' } })) === 0; i += 1) {
        await new Promise((resolve) => setImmediate(resolve));
      }

      const listed = await notifications.list(author.id, {});
      expect(listed.items.map((i) => i.type).sort()).toEqual(['comment', 'connection_request', 'post_liked']);
      for (const item of listed.items) {
        expect(Object.keys(item.actor ?? {}).sort()).toEqual(CARD_FIELDS);
        expect(item.actor).toMatchObject({ id: actor.id, username: actor.username });
      }
      noPrivateValues(listed, [actor, author]);

      // The live push carries the same card.
      const pushes = emitToUser.mock.calls.filter(([id]) => id === author.id).map(([, payload]) => payload as { latest?: { actor?: object } });
      expect(pushes.length).toBeGreaterThan(0);
      for (const push of pushes) if (push.latest?.actor) expect(Object.keys(push.latest.actor).sort()).toEqual(CARD_FIELDS);
      noPrivateValues(pushes, [actor, author]);
    });

    it('an alert-match notification carries only the alert, source and date: nothing about the post author beyond the card', async () => {
      const author = await person({ visibility: 'public' });
      const sub = await person();
      const made = await alerts.create(sub.id, { name: 'Hackathons', conditions: { postTypes: ['hackathon'] } });
      const post = await publish(author.id);

      await matcher.run(post.id);

      const listed = await notifications.list(sub.id, {});
      const item = listed.items.find((i) => i.type === NotificationType.CUSTOM_MATCH)!;
      expect(item).toBeDefined();
      expect(Object.keys(item.data as object).sort()).toEqual(['alertName', 'publishedAt', 'ruleId', 'source']);
      expect(item.data).toMatchObject({ ruleId: made.id });
      expect(Object.keys(item.actor ?? {}).sort()).toEqual(CARD_FIELDS);
      noPrivateValues(listed, [author, sub]);
    });
  });

  describe('custom-alert matching never uses a private profile', () => {
    it('a private author is not matched by school, city or organisation, but the post\'s own words still match', async () => {
      const school = (await prisma.institution.create({ data: { name: `School ${tag()}`, type: 'college', status: 'approved' } })).institutionId;
      const org = (await prisma.organization.create({ data: { legalName: `Org ${tag()}`, domain: `${tag()}.example.test`, orgType: 'startup', status: 'approved' } })).id;
      const city = `Faketown${tag()}`;
      const priv = await person({ visibility: 'private', institutionId: school, location: `${city}, Tamil Nadu` });
      await prisma.userEmployment.create({ data: { userId: priv.id, organisationName: 'Acme', organizationId: org, title: 'Engineer' } });

      const bySchool = await person({ institutionId: school });
      await alerts.create(bySchool.id, { name: 'My school', conditions: { school: { me: true } } });
      const byOrg = await person();
      await alerts.create(byOrg.id, { name: 'Org', conditions: { org: { ids: [org] } } });
      const byWords = await person();
      await alerts.create(byWords.id, { name: 'Solar', conditions: { keywords: ['solar'] } });

      const post = await publish(priv.id);
      await matcher.run(post.id);

      expect(await prisma.alertMatch.count({ where: { postId: post.id, userId: bySchool.id } })).toBe(0);
      expect(await prisma.alertMatch.count({ where: { postId: post.id, userId: byOrg.id } })).toBe(0);
      expect(await prisma.alertMatch.count({ where: { postId: post.id, userId: byWords.id } })).toBe(1);
      // the same alerts DO work for a public author with the same profile data (the control)
      const pub = await person({ institutionId: school });
      const pubPost = await publish(pub.id);
      await matcher.run(pubPost.id);
      expect(await prisma.alertMatch.count({ where: { postId: pubPost.id, userId: bySchool.id } })).toBe(1);
    });

    it('an author\'s private city is not used for a city alert, while a public one is when the post names no place', async () => {
      const city = 'trichy'; // a place the matcher knows
      const priv = await person({ visibility: 'private', location: `${city}, Tamil Nadu` });
      const pub = await person({ location: `${city}, Tamil Nadu` });
      const sub = await person();
      await alerts.create(sub.id, { name: 'City', conditions: { place: { cities: [city] } } });

      const privPost = await publish(priv.id);
      const pubPost = await publish(pub.id);
      await matcher.run(privPost.id);
      await matcher.run(pubPost.id);

      expect(await prisma.alertMatch.count({ where: { userId: sub.id, postId: privPost.id } })).toBe(0);
      expect(await prisma.alertMatch.count({ where: { userId: sub.id, postId: pubPost.id } })).toBe(1);
    });
  });

  describe('blocked people are left out', () => {
    it('search (people, posts, suggestions), "people you may know" and engagement notifications all skip a block, in either direction', async () => {
      const word = `zv${tag()}`;
      const viewer = await person({ fullName: `${word} Viewer` });
      const blockedByMe = await person({ fullName: `${word} Mine` });
      const blockedMe = await person({ fullName: `${word} Theirs` });
      const stranger = await person({ fullName: `${word} Stranger` });
      await relationships.block(viewer.id, blockedByMe.id);
      await relationships.block(blockedMe.id, viewer.id);
      const posts = {
        mine: await publish(blockedByMe.id, { title: `${word} post mine` }),
        theirs: await publish(blockedMe.id, { title: `${word} post theirs` }),
        stranger: await publish(stranger.id, { title: `${word} post stranger` }),
      };

      // search: people and posts
      const people = await search.search(viewer.id, word, 'people', {}, undefined, 30);
      expect(people.items.map((i) => i.id)).toEqual(expect.arrayContaining([stranger.id]));
      expect(people.items.map((i) => i.id)).not.toContain(blockedByMe.id);
      expect(people.items.map((i) => i.id)).not.toContain(blockedMe.id);
      const found = await search.search(viewer.id, word, 'posts', {}, undefined, 30);
      expect(found.items.map((i) => i.id)).toEqual([posts.stranger.id]);

      // search suggestions (the type-ahead)
      const suggested = JSON.stringify(await search.suggest(viewer.id, word));
      expect(suggested).toContain(stranger.id);
      expect(suggested).not.toContain(blockedByMe.id);
      expect(suggested).not.toContain(blockedMe.id);
      expect(suggested).not.toContain(posts.mine.id);
      expect(suggested).not.toContain(posts.theirs.id);

      // "people you may know": give both blocked people a strong tie (the same school) with the viewer
      const school = (await prisma.institution.create({ data: { name: `School ${tag()}`, type: 'college', status: 'approved' } })).institutionId;
      await prisma.user.updateMany({ where: { id: { in: [viewer.id, blockedByMe.id, blockedMe.id, stranger.id] } }, data: { institutionId: school } });
      store.clear();
      const ids = (await relationships.suggestions(viewer.id)).items.map((i) => i.user.id);
      expect(ids).toContain(stranger.id);
      expect(ids).not.toContain(blockedByMe.id);
      expect(ids).not.toContain(blockedMe.id);

      // engagement notifications: the like and comment stand, but nothing reaches the bell
      const myPost = await publish(viewer.id);
      for (const blocked of [blockedByMe, blockedMe]) {
        await engagement.setLike(blocked.id, myPost.id, true);
        await engagement.addComment(blocked.id, myPost.id, 'hello');
      }
      expect(await prisma.postComment.count({ where: { postId: myPost.id } })).toBe(2);
      expect(await notes.count({ where: { userId: viewer.id, actorId: { in: [blockedByMe.id, blockedMe.id] } } })).toBe(0);
      await engagement.setLike(stranger.id, myPost.id, true); // the control: a stranger does notify
      expect(await notes.count({ where: { userId: viewer.id, actorId: stranger.id, type: 'post_liked' } })).toBe(1);
    });
  });

  describe('emails contain only what the person\'s own settings allow', () => {
    const NOW = new Date('2026-11-08T03:35:00Z'); // 09:05 in India
    const sendAll = async (userId: string) => {
      for (let i = 0; i < 100; i += 1) {
        if ((await prisma.emailOutbox.count({ where: { userId, status: 'pending' } })) === 0) return;
        await outbox.drain();
      }
      throw new Error('the queue never reached this test email');
    };
    const ruleWithMatch = async (userId: string, title: string, over: { email?: boolean; enabled?: boolean } = {}) => {
      const rule = await prisma.notificationRule.create({
        data: { userId, name: `Rule ${tag()}`, email: over.email ?? true, bell: true, enabled: over.enabled ?? true, conditions: { tags: ['iot'] } },
      });
      const post = await publish(userId, { title });
      await prisma.alertMatch.create({ data: { ruleId: rule.id, userId, postId: post.id, matchedAt: new Date(NOW.getTime() - 3_600_000) } });
      return rule;
    };

    it('the digest lists only the alerts set to email, never another person\'s matches, and shows no email, phone or birth date', async () => {
      const me = await person();
      const other = await person();
      for (const u of [me, other]) await prisma.notificationPreference.create({ data: { userId: u.id, emailDigest: true, digestHour: 9 } });
      const tg = tag();
      await ruleWithMatch(me.id, `Emailed ${tg}`);
      await ruleWithMatch(me.id, `BellOnly ${tg}`, { email: false });
      await ruleWithMatch(me.id, `SwitchedOff ${tg}`, { enabled: false });
      await ruleWithMatch(other.id, `OthersMatch ${tg}`);

      expect(await digest.digestFor(me.id, '2026-11-08', NOW)).toBe(true);

      const [mail] = await prisma.emailOutbox.findMany({ where: { userId: me.id } });
      expect(mail!.html).toContain(`Emailed ${tg}`);
      for (const secret of [`BellOnly ${tg}`, `SwitchedOff ${tg}`, `OthersMatch ${tg}`, other.email, other.username]) {
        expect(mail!.html).not.toContain(secret);
        expect(mail!.text).not.toContain(secret);
      }
      const dob = new Date(me.dateOfBirth as Date);
      const birthYear = String(dob.getUTCFullYear());
      const birthIso = dob.toISOString().slice(0, 10);
      for (const secret of [me.email, me.phone!, birthIso, 'dateOfBirth']) {
        expect(mail!.html).not.toContain(secret);
        expect(mail!.text).not.toContain(secret);
      }
      const birthYearLeak = new RegExp(`(^|\\D)${birthYear}(\\D|$)`);
      expect(mail!.html).not.toMatch(birthYearLeak);
      expect(mail!.text).not.toMatch(birthYearLeak);
      // it goes only to the person's own address
      await sendAll(me.id);
      const sentToMe = send.mock.calls.filter(([m]) => m.to === me.email);
      expect(sentToMe).toHaveLength(1);
      expect(send.mock.calls.some(([m]) => m.to === other.email && String(m.html).includes(`Emailed ${tg}`))).toBe(false);
    });

    it('with the digest switched off, no email is queued and the match stays unsent', async () => {
      const me = await person();
      await prisma.notificationPreference.create({ data: { userId: me.id, emailDigest: false, digestHour: 9 } });
      await ruleWithMatch(me.id, `Quiet ${tag()}`);
      expect(await digest.digestFor(me.id, '2026-11-08', NOW)).toBe(false);
      expect(await prisma.emailOutbox.count({ where: { userId: me.id } })).toBe(0);
      expect(await prisma.alertMatch.count({ where: { userId: me.id, emailedAt: null } })).toBe(1);
    });

    it('a critical email holds the title and the person\'s first name and nothing else about them, and not the actor\'s details', async () => {
      const me = await person({ firstName: 'Meera' });
      const actor = await person();
      await notifications.write({
        userId: me.id,
        type: NotificationType.SECURITY_ALERT,
        title: 'Your password was changed',
        actorId: actor.id,
        eventId: randomUUID(),
      });
      const [mail] = await prisma.emailOutbox.findMany({ where: { userId: me.id } });
      expect(mail).toMatchObject({ kind: 'critical', subject: 'Your password was changed' });
      expect(mail!.html).toContain('Meera');
      for (const secret of [me.email, me.phone!, actor.email, actor.phone!, actor.username, actor.fullName]) {
        expect(mail!.html).not.toContain(secret);
        expect(mail!.text).not.toContain(secret);
      }
    });

    it('a wallet email follows its own switch: none until it is turned on, and a top-up never sends the spend email', async () => {
      const me = await person();
      await notifications.notifyWallet({ userId: me.id, kind: 'spend', amount: -1, title: 'Credits spent', eventId: randomUUID() });
      expect(await prisma.emailOutbox.count({ where: { userId: me.id } })).toBe(0);

      await prisma.notificationPreference.update({ where: { userId: me.id }, data: { emailWalletSpend: true } });
      await notifications.notifyWallet({ userId: me.id, kind: 'topup', amount: 5, title: 'Credits added', eventId: randomUUID() });
      expect(await prisma.emailOutbox.count({ where: { userId: me.id } })).toBe(0);
      await notifications.notifyWallet({ userId: me.id, kind: 'spend', amount: -1, title: 'Credits spent', eventId: randomUUID() });
      const rows = await prisma.emailOutbox.findMany({ where: { userId: me.id } });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ kind: 'wallet', subject: 'Credits spent' });
    });
  });
});
