/// <reference types="jest" />

import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { jest } from '@jest/globals';
import { ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { AuditService } from '../../../libs/audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaModule } from '../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { AlertMatcherService } from './alert-matcher.service';
import { AlertsService, MAX_ALERTS } from './alerts.service';

const databaseUrl = process.env.DATABASE_URL;
const isCi =
  process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true' || process.env.VERCEL === '1';
if (!databaseUrl && isCi) throw new Error('alert tests require DATABASE_URL.');
const describeDb = databaseUrl ? describe : describe.skip;

/**
 * Custom alerts on the real constraints and indexes: the limits, "my school"
 * resolved from the profile, and a published post reaching exactly the right
 * people. Only the notification writer is a stand-in, so what it was asked to
 * write can be read back. (audit_log is append-only, so the people stay in the
 * test database.)
 */
describeDb('Custom alerts (real database)', () => {
  jest.setTimeout(60_000); // other suites share this database; give a busy run room
  let module: TestingModule;
  let prisma: PrismaService;
  let alerts: AlertsService;
  let matcher: AlertMatcherService;
  const write = jest.fn(async (_input: Record<string, unknown>) => ({}));

  const tag = () => randomUUID().slice(0, 8);

  const school = async () =>
    (await prisma.institution.create({ data: { name: `School ${tag()}`, type: 'college', status: 'approved' } })).institutionId;
  const org = async () =>
    (await prisma.organization.create({ data: { legalName: `Org ${tag()}`, domain: `${tag()}.example.test`, orgType: 'startup', status: 'approved' } })).id;

  const person = async (over: Record<string, unknown> = {}) => {
    const t = tag();
    return (
      await prisma.user.create({
        data: {
          fullName: `Alert ${t}`,
          firstName: 'Alert',
          lastName: t,
          username: `al${t}`,
          email: `alert-${t}@iihub.test`,
          consentAt: new Date(),
          accountState: 'active',
          // Known to be an adult, so a public profile can be matched; tests override it.
          dateOfBirth: new Date('1995-01-01'),
          ...over,
        },
      })
    ).id;
  };

  /**
   * The database's clock, not Node's. An alert's createdAt is stamped by Postgres, and the
   * matcher skips alerts newer than the post; with the database clock a few ms ahead of
   * Node's (measured ~5 ms locally), a post stamped with `new Date()` right after an alert
   * was made looked older than the alert and matched no one, at random.
   */
  const dbNow = async () => (await prisma.$queryRaw<[{ now: Date }]>`SELECT clock_timestamp() AS now`)[0].now;

  const publish = async (authorId: string, over: Record<string, unknown> = {}) =>
    (
      await prisma.post.create({
        data: {
          authorId,
          accountType: 'individual',
          accountId: authorId,
          postType: 'hackathon',
          status: 'published',
          title: 'Smart irrigation hackathon',
          body: 'Build a solar powered controller.',
          details: { tags: 'agritech,iot' },
          publishedAt: await dbNow(),
          ...over,
        },
        select: { id: true },
      })
    ).id;

  /** People whose whole bell is switched off, for the test that needs it. */
  const bellOff = new Set<string>();
  const notified = () => write.mock.calls.map((c) => (c[0] as { userId: string }).userId);

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [PrismaModule],
      providers: [
        AlertsService,
        AlertMatcherService,
        AuditService,
        {
          provide: NotificationsService,
          useValue: {
            write,
            eventIdFor: (...p: string[]) => p.join('|'),
            bellOn: async (ids: string[]) => new Map(ids.map((id) => [id, !bellOff.has(id)])),
          },
        },
      ],
    }).compile();
    prisma = module.get(PrismaService);
    alerts = module.get(AlertsService);
    matcher = module.get(AlertMatcherService);
  });

  afterAll(async () => {
    await module.close();
  });

  beforeEach(() => {
    write.mockClear();
    bellOff.clear();
  });

  describe('building alerts', () => {
    it('turns "my school" and "my city" into the person\'s own values, and audits it', async () => {
      const s = await school();
      const me = await person({ institutionId: s, location: 'Chennai, Tamil Nadu' });
      const made = await alerts.create(me, { name: 'My school and city', conditions: { school: { me: true }, city: { me: true } } });

      expect(made.conditions).toEqual({ school: { me: true, ids: [s] }, city: { me: true, names: ['chennai'] } });
      expect(await prisma.notificationRuleAnchor.findMany({ where: { ruleId: made.id } })).toEqual([{ ruleId: made.id, facet: 'school', value: s }]);
      expect(await prisma.auditLog.count({ where: { actorId: me, action: 'alert_create' } })).toBe(1);
    });

    it('asks for a school or a city on the profile before "my school" or "my city" can be used', async () => {
      const me = await person();
      await expect(alerts.create(me, { name: 'x', conditions: { school: { me: true } } })).rejects.toBeInstanceOf(UnprocessableEntityException);
      await expect(alerts.create(me, { name: 'x', conditions: { city: { me: true } } })).rejects.toBeInstanceOf(UnprocessableEntityException);
    });

    it('TC_ALERT_001: allows 5 alerts in total, each with email optional, and refuses a sixth', async () => {
      expect(MAX_ALERTS).toBe(5);
      const me = await person();
      // Every one of the five may use email; three do, two do not.
      for (let i = 0; i < MAX_ALERTS; i += 1) {
        await alerts.create(me, { name: `Alert ${i}`, conditions: { tags: [`t${i}`] }, email: i < 3 });
      }
      const sixth = alerts.create(me, { name: 'Sixth', conditions: { tags: ['six'] } });
      await expect(sixth).rejects.toBeInstanceOf(ConflictException);
      await expect(sixth).rejects.toThrow('You can have up to 5 alerts. Remove one to add another.');

      const listed = await alerts.list(me);
      expect(listed.limits).toEqual({ alerts: 5, email: 5 });
      expect(listed.items).toHaveLength(5);
      expect(listed.items.every((a) => a.bell)).toBe(true);
      expect(listed.items.filter((a) => a.email)).toHaveLength(3);

      // Removing one makes room again.
      await alerts.remove(me, listed.items[0].id);
      await expect(alerts.create(me, { name: 'Back to five', conditions: { tags: ['five'] }, email: true })).resolves.toMatchObject({ email: true });
    });

    it('TC_ALERT_002: two creates at once still leave the person under the limit', async () => {
      const me = await person();
      // One slot left, and two creates that arrive together.
      for (let i = 0; i < MAX_ALERTS - 1; i += 1) {
        await alerts.create(me, { name: `Alert ${i}`, conditions: { tags: [tag()] } });
      }

      const results = await Promise.allSettled([
        alerts.create(me, { name: 'First', conditions: { tags: [tag()] } }),
        alerts.create(me, { name: 'Second', conditions: { tags: [tag()] } }),
      ]);
      const won = results.filter((r) => r.status === 'fulfilled');
      const refused = results.filter((r) => r.status === 'rejected');

      // One took the last slot; the other was told the limit, not let past it.
      expect(won).toHaveLength(1);
      expect(refused).toHaveLength(1);
      expect(refused[0].reason).toBeInstanceOf(ConflictException);
      expect(refused[0].reason.message).toBe(
        'You can have up to 5 alerts. Remove one to add another.',
      );

      const listed = await alerts.list(me);
      expect(listed.items).toHaveLength(MAX_ALERTS);
      expect(listed.limits).toEqual({ alerts: MAX_ALERTS, email: MAX_ALERTS });
    });

    it('TC_ALERT_001: keeps alerts made before the limit fell to 5, and only stops new ones until the person is under it', async () => {
      const me = await person();
      // Seven alerts from the old limit of 10, written straight to the table as the old code would have.
      for (let i = 0; i < 7; i += 1) {
        await prisma.notificationRule.create({ data: { userId: me, name: `Old ${i}`, bell: true, email: false, conditions: { tags: [`old${i}`] } } });
      }

      await expect(alerts.create(me, { name: 'New', conditions: { tags: ['new'] } })).rejects.toThrow(
        'You have 7 alerts from before the limit changed to 5. They keep working; remove 3 to add a new one.',
      );

      // The old ones still work: all are listed, and can be switched off and renamed.
      const listed = await alerts.list(me);
      expect(listed.items).toHaveLength(7);
      await expect(alerts.update(me, listed.items[0].id, { enabled: false })).resolves.toMatchObject({ enabled: false });
      await expect(alerts.update(me, listed.items[1].id, { name: 'Renamed' })).resolves.toMatchObject({ name: 'Renamed' });

      // Down to 4, a new one fits again.
      for (const old of listed.items.slice(0, 3)) await alerts.remove(me, old.id);
      await expect(alerts.create(me, { name: 'New', conditions: { tags: ['new'] } })).resolves.toMatchObject({ name: 'New' });
      expect((await alerts.list(me)).items).toHaveLength(5);
    });

    it('lets only one of two simultaneous creates take the last place', async () => {
      const me = await person();
      for (let i = 0; i < MAX_ALERTS - 1; i += 1) await alerts.create(me, { name: `A${i}`, conditions: { tags: [`t${i}`] } });

      const results = await Promise.allSettled([
        alerts.create(me, { name: 'Race 1', conditions: { tags: ['race1'] } }),
        alerts.create(me, { name: 'Race 2', conditions: { tags: ['race2'] } }),
      ]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect((await alerts.list(me)).items).toHaveLength(MAX_ALERTS);
    });

    it('rewrites the lookup rows when the conditions change, and removes them with the alert', async () => {
      const me = await person();
      const made = await alerts.create(me, { name: 'Tags', conditions: { tags: ['iot'] } });

      await alerts.update(me, made.id, { conditions: { postTypes: ['thesis'] } });
      expect((await prisma.notificationRuleAnchor.findMany({ where: { ruleId: made.id } })).map((a) => `${a.facet}:${a.value}`)).toEqual(['type:thesis']);

      await alerts.remove(me, made.id);
      expect(await prisma.notificationRuleAnchor.count({ where: { ruleId: made.id } })).toBe(0);
      expect(await prisma.auditLog.count({ where: { actorId: me, action: 'alert_delete' } })).toBe(1);
    });

    it('keeps other people out: an alert is only ever the owner\'s', async () => {
      const [owner, other] = [await person(), await person()];
      const made = await alerts.create(owner, { name: 'Mine', conditions: { tags: ['iot'] } });
      await expect(alerts.update(other, made.id, { enabled: false })).rejects.toBeInstanceOf(NotFoundException);
      await expect(alerts.remove(other, made.id)).rejects.toBeInstanceOf(NotFoundException);
      expect((await alerts.list(other)).items).toHaveLength(0);
    });
  });

  describe('a published post reaching the right people', () => {
    it('notifies someone from the organisation who studied at the author\'s school - and no one else', async () => {
      const [s, o] = [await school(), await org()];
      const author = await person({ institutionId: s });
      await prisma.userEmployment.create({ data: { userId: author, organisationName: 'Acme', organizationId: o, title: 'Engineer' } });

      const wantsBoth = await person({ institutionId: s });
      await alerts.create(wantsBoth, { name: 'Org people from my school', conditions: { org: { ids: [o] }, school: { me: true } } });

      const wrongSchool = await person({ institutionId: await school() });
      await alerts.create(wrongSchool, { name: 'Org people from my school', conditions: { org: { ids: [o] }, school: { me: true } } });

      const typeOnly = await person();
      await alerts.create(typeOnly, { name: 'Hackathons', conditions: { postTypes: ['hackathon'] } });
      const wrongType = await person();
      await alerts.create(wrongType, { name: 'Theses', conditions: { postTypes: ['thesis'] } });

      const authorsOwn = await alerts.create(author, { name: 'My own posts', conditions: { postTypes: ['hackathon'] } });
      const disabled = await person();
      const off = await alerts.create(disabled, { name: 'Off', conditions: { postTypes: ['hackathon'] } });
      await alerts.update(disabled, off.id, { enabled: false });

      const postId = await publish(author);
      await matcher.run(postId);

      const who = notified();
      expect(who).toEqual(expect.arrayContaining([wantsBoth, typeOnly]));
      expect(who).not.toContain(wrongSchool);
      expect(who).not.toContain(wrongType);
      expect(who).not.toContain(author); // never told about their own post
      expect(who).not.toContain(disabled);
      expect(authorsOwn.id).toBeDefined();

      expect(write).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: wantsBoth,
          type: 'custom_match',
          title: 'Smart irrigation hackathon',
          data: expect.objectContaining({ alertName: 'Org people from my school' }),
          actorId: author,
          entityType: 'post',
          entityId: postId,
          eventId: expect.stringContaining(`custom_match|`),
        }),
      );
    });

    it('never matches on a private profile, but still matches what is on the post itself', async () => {
      const s = await school();
      const privateAuthor = await person({ institutionId: s, visibility: 'private' });
      const bySchool = await person({ institutionId: s });
      await alerts.create(bySchool, { name: 'My school', conditions: { school: { me: true } } });
      const byTag = await person();
      await alerts.create(byTag, { name: 'IoT', conditions: { tags: ['iot'] } });

      await matcher.run(await publish(privateAuthor));

      expect(notified()).toContain(byTag);
      expect(notified()).not.toContain(bySchool);
    });

    it('matches on who the author is whatever their age, but only when they allow it', async () => {
      const s = await school();
      const sub = await person({ institutionId: s });
      await alerts.create(sub, { name: 'My school', conditions: { school: { me: true } } });

      const adult = await person({ institutionId: s });
      const child = await person({ institutionId: s, dateOfBirth: new Date(Date.now() - 15 * 365.25 * 86_400_000) });
      const unknown = await person({ institutionId: s, dateOfBirth: null });
      const optedOut = await person({ institutionId: s, allowAlertMatching: false });

      await matcher.run(await publish(optedOut));
      expect(notified()).not.toContain(sub);
      for (const author of [adult, child, unknown]) {
        write.mockClear();
        await matcher.run(await publish(author));
        expect(notified()).toContain(sub);
      }
    });

    it('still matches what the post says when the author is a child or has opted out', async () => {
      const child = await person({ dateOfBirth: new Date(Date.now() - 15 * 365.25 * 86_400_000), allowAlertMatching: false });
      const sub = await person();
      await alerts.create(sub, { name: 'IoT', conditions: { tags: ['iot'] } });

      await matcher.run(await publish(child));
      expect(notified()).toContain(sub);
    });

    it('records one match and one notification however often it runs, and on five workers at once', async () => {
      const author = await person();
      const sub = await person();
      const made = await alerts.create(sub, { name: 'Hackathons', conditions: { postTypes: ['hackathon'] } });
      const postId = await publish(author);

      // Five workers race on the same post: only the one that claims the match writes.
      await Promise.all(Array.from({ length: 5 }, () => matcher.run(postId)));
      await matcher.run(postId);

      expect(await prisma.alertMatch.count({ where: { ruleId: made.id, postId } })).toBe(1);
      expect(write.mock.calls.filter((c) => (c[0] as { userId: string }).userId === sub)).toHaveLength(1);
      expect(await prisma.alertMatch.findFirst({ where: { ruleId: made.id, postId } })).toMatchObject({ notified: true, emailedAt: null });
    });

    it('ignores a draft, and a post that was removed', async () => {
      const author = await person();
      const sub = await person();
      await alerts.create(sub, { name: 'Hackathons', conditions: { postTypes: ['hackathon'] } });

      await matcher.run(await publish(author, { status: 'draft', publishedAt: null }));
      await matcher.run(await publish(author, { deletedAt: new Date() }));
      expect(notified()).not.toContain(sub);
    });

    it('matches an organisation page post to people who follow that organisation\'s alert', async () => {
      const o = await org();
      const orgAccount = await person({ accountType: 'organization' });
      const sub = await person();
      await alerts.create(sub, { name: 'This organisation', conditions: { org: { ids: [o] } } });

      await matcher.run(await publish(orgAccount, { accountType: 'organization', accountId: o }));
      expect(notified()).toContain(sub);
    });
  });

  describe('delivery: always in the notifications, email optional', () => {
    it('writes an in-app notification for every match, whether or not email is on', async () => {
      const author = await person();
      const plain = await person();
      const plainAlert = await alerts.create(plain, { name: 'Plain', conditions: { postTypes: ['hackathon'] } });
      const withEmail = await person();
      const emailAlert = await alerts.create(withEmail, { name: 'Emailed', conditions: { postTypes: ['hackathon'] }, email: true });
      const postId = await publish(author);

      await matcher.run(postId);

      expect(notified()).toEqual(expect.arrayContaining([plain, withEmail]));
      for (const id of [plainAlert.id, emailAlert.id]) {
        expect(await prisma.alertMatch.findFirst({ where: { ruleId: id, postId } })).toMatchObject({ notified: true, emailedAt: null });
      }
    });

    it('has no email-only mode: a request to leave the bell is refused, and email stays an extra', async () => {
      const me = await person();
      await expect(alerts.create(me, { name: 'Email only', conditions: { tags: ['iot'] }, bell: false, email: true })).rejects.toThrow(/always appear in your notifications/);
      const made = await alerts.create(me, { name: 'With email', conditions: { tags: ['iot'] }, email: true });
      expect(made).toMatchObject({ bell: true, email: true });
      await expect(alerts.update(me, made.id, { bell: false })).rejects.toThrow(/always appear in your notifications/);
      const turnedOff = await alerts.update(me, made.id, { email: false });
      expect(turnedOff).toMatchObject({ bell: true, email: false });
      // and the database itself refuses an alert that is not in the notifications
      await expect(prisma.notificationRule.update({ where: { id: made.id }, data: { bell: false } })).rejects.toThrow();
    });

    it('when the person has switched off the whole bell, still records and lists the match, but writes no bell notification', async () => {
      const author = await person();
      const quiet = await person();
      const made = await alerts.create(quiet, { name: 'Quiet', conditions: { postTypes: ['hackathon'] } });
      bellOff.add(quiet);

      await matcher.run(await publish(author));

      expect(notified()).not.toContain(quiet);
      expect(await prisma.alertMatch.findFirst({ where: { ruleId: made.id } })).toMatchObject({ notified: false });
      const history = await alerts.history(quiet, {});
      expect(history.items).toHaveLength(1);
      expect(history.items[0]).toMatchObject({ inBell: false, alert: { id: made.id, email: false } });
    });
  });

  describe('only new posts', () => {
    it('does not reach back to a post published before the alert existed', async () => {
      const author = await person();
      const oldPost = await publish(author, { publishedAt: new Date(Date.now() - 3_600_000) });
      const sub = await person();
      const made = await alerts.create(sub, { name: 'Hackathons', conditions: { postTypes: ['hackathon'] } });

      await matcher.run(oldPost);
      expect(await prisma.alertMatch.count({ where: { ruleId: made.id } })).toBe(0);
      expect(notified()).not.toContain(sub);

      await matcher.run(await publish(author));
      expect(await prisma.alertMatch.count({ where: { ruleId: made.id } })).toBe(1);
    });
  });

  describe('the post\'s own place', () => {
    const alertFor = async (place: Record<string, string[]>) => {
      const sub = await person();
      await alerts.create(sub, { name: 'Place', conditions: { place } });
      return sub;
    };

    it('matches by city and by state from what the post says, and not another city', async () => {
      const author = await person();
      const trichy = await alertFor({ cities: ['trichy'] });
      const tamilNadu = await alertFor({ states: ['tamil nadu'] });
      const pune = await alertFor({ cities: ['pune'] });

      await matcher.run(await publish(author, { details: { location: 'Tiruchirappalli' } }));
      expect(notified()).toEqual(expect.arrayContaining([trichy, tamilNadu]));
      expect(notified()).not.toContain(pune);

      write.mockClear();
      await matcher.run(await publish(author, { postType: 'hackathon', details: { venue: 'IIT Madras, Chennai' } }));
      expect(notified()).toContain(tamilNadu);
      expect(notified()).not.toContain(trichy);
    });

    it('prefers the post\'s place over the author\'s own city', async () => {
      const author = await person({ location: 'Trichy, Tamil Nadu' });
      const inPune = await alertFor({ cities: ['pune'] });
      const inTrichy = await alertFor({ cities: ['trichy'] });

      await matcher.run(await publish(author, { details: { location: 'Pune' } }));
      expect(notified()).toContain(inPune);
      expect(notified()).not.toContain(inTrichy);
    });

    it('uses the author\'s public city only when the post names no place', async () => {
      const author = await person({ location: 'Trichy, Tamil Nadu' });
      const privateAuthor = await person({ location: 'Trichy, Tamil Nadu', visibility: 'private' });
      const inTrichy = await alertFor({ cities: ['trichy'] });

      await matcher.run(await publish(author, { details: {} }));
      expect(notified()).toContain(inTrichy);

      write.mockClear();
      await matcher.run(await publish(privateAuthor, { details: {} }));
      expect(notified()).not.toContain(inTrichy);
    });
  });

  describe('organisations I follow', () => {
    it('matches a post by a followed organisation, and not one by an organisation the person does not follow', async () => {
      const [followed, other] = [await org(), await org()];
      const orgAccount = await person({ accountType: 'organization' });
      const sub = await person();
      await alerts.create(sub, { name: 'Followed', conditions: { following: true } });
      await prisma.orgFollow.create({ data: { userId: sub, orgId: followed } });

      await matcher.run(await publish(orgAccount, { accountType: 'organization', accountId: followed }));
      expect(notified()).toContain(sub);

      write.mockClear();
      await matcher.run(await publish(orgAccount, { accountType: 'organization', accountId: other }));
      expect(notified()).not.toContain(sub);

      write.mockClear();
      await matcher.run(await publish(orgAccount)); // a person's post, not a page's
      expect(notified()).not.toContain(sub);
    });
  });

  describe('words', () => {
    it('needs all of keywordsAll and any of keywords', async () => {
      const author = await person();
      const all = await person();
      await alerts.create(all, { name: 'All', conditions: { keywordsAll: ['irrigation', 'solar'] } });
      const allMissing = await person();
      await alerts.create(allMissing, { name: 'Missing', conditions: { keywordsAll: ['irrigation', 'tableau'] } });
      const any = await person();
      await alerts.create(any, { name: 'Any', conditions: { keywords: ['tableau', 'controller'] } });

      await matcher.run(await publish(author));
      expect(notified()).toEqual(expect.arrayContaining([all, any]));
      expect(notified()).not.toContain(allMissing);
    });
  });

  describe('the job queue', () => {
    it('is filled by a publish, claimed once, and finished', async () => {
      const author = await person();
      const sub = await person();
      const made = await alerts.create(sub, { name: 'Hackathons', conditions: { postTypes: ['hackathon'] } });
      const postId = await publish(author);
      await prisma.alertMatchJob.create({ data: { postId } });

      await matcher.drain(5000);
      await matcher.drain(5000);

      expect(await prisma.alertMatchJob.findUnique({ where: { postId } })).toMatchObject({ status: 'done', attempts: 1 });
      expect(await prisma.alertMatch.count({ where: { ruleId: made.id, postId } })).toBe(1);
    });

    it('is retried after a failure and given up after five tries', async () => {
      const postId = await publish(await person());
      await prisma.alertMatchJob.create({ data: { postId } });
      const spy = jest.spyOn(matcher, 'run').mockRejectedValue(new Error('boom'));
      for (let i = 0; i < 5; i += 1) {
        await prisma.alertMatchJob.update({ where: { postId }, data: { nextAttemptAt: new Date(Date.now() - 60_000) } });
        await matcher.drain(5000);
      }
      spy.mockRestore();
      expect(await prisma.alertMatchJob.findUnique({ where: { postId } })).toMatchObject({ status: 'failed', attempts: 5 });
    });
  });

  describe('management and history', () => {
    it('shows each alert\'s match count and last matched date', async () => {
      const author = await person();
      const sub = await person();
      const busy = await alerts.create(sub, { name: 'Busy', conditions: { postTypes: ['hackathon'] } });
      const quiet = await alerts.create(sub, { name: 'Quiet', conditions: { postTypes: ['thesis'] } });
      await matcher.run(await publish(author));
      await matcher.run(await publish(author));

      const listed = (await alerts.list(sub)).items;
      expect(listed.find((a) => a.id === busy.id)).toMatchObject({ matchCount: 2, lastMatchedAt: expect.any(Date) });
      expect(listed.find((a) => a.id === quiet.id)).toMatchObject({ matchCount: 0, lastMatchedAt: null });
    });

    it('lists every matching post of every alert, newest first and in pages', async () => {
      const author = await person();
      const sub = await person();
      const bell = await alerts.create(sub, { name: 'Bell', conditions: { tags: ['iot'] } });
      const mail = await alerts.create(sub, { name: 'Mail', conditions: { postTypes: ['hackathon'] }, email: true });
      const first = await publish(author, { title: 'First' });
      await matcher.run(first);
      const second = await publish(author, { title: 'Second' });
      await matcher.run(second);

      const everything = await alerts.history(sub, { limit: 50 });
      expect(everything.items.map((i) => `${i.post.title}/${i.alert.name}`)).toEqual(expect.arrayContaining(['Second/Mail', 'Second/Bell', 'First/Mail', 'First/Bell']));
      expect(everything.items).toHaveLength(4);
      expect(everything.items.every((i) => i.inBell === true)).toBe(true);
      expect(everything.items.filter((i) => i.alert.id === mail.id).every((i) => i.alert.email === true)).toBe(true);
      expect(everything.items.filter((i) => i.alert.id === bell.id).every((i) => i.alert.email === false)).toBe(true);

      const onlyMail = await alerts.history(sub, { ruleId: mail.id });
      expect(onlyMail.items.map((i) => i.post.title)).toEqual(['Second', 'First']);

      const page1 = await alerts.history(sub, { limit: 3 });
      expect(page1.items).toHaveLength(3);
      expect(page1.nextCursor).not.toBeNull();
      const page2 = await alerts.history(sub, { limit: 3, cursor: page1.nextCursor! });
      expect(page2.items).toHaveLength(1);
      expect(new Set([...page1.items, ...page2.items].map((i) => i.id)).size).toBe(4);
    });

    it('hides other people\'s matches and posts that were removed', async () => {
      const author = await person();
      const [a, b] = [await person(), await person()];
      await alerts.create(a, { name: 'A', conditions: { postTypes: ['hackathon'] } });
      await alerts.create(b, { name: 'B', conditions: { postTypes: ['hackathon'] } });
      const postId = await publish(author);
      await matcher.run(postId);

      expect((await alerts.history(a, {})).items).toHaveLength(1);
      expect((await alerts.history(b, {})).items.every((i) => i.alert.name === 'B')).toBe(true);

      await prisma.post.update({ where: { id: postId }, data: { deletedAt: new Date() } });
      expect((await alerts.history(a, {})).items).toHaveLength(0);
    });

    it('keeps the sentence the person typed', async () => {
      const me = await person();
      const made = await alerts.create(me, { name: 'Jobs', conditions: { postTypes: ['job_opening'] }, originalQuery: 'Data Analyst jobs around Trichy' });
      expect((await alerts.list(me)).items.find((a) => a.id === made.id)?.originalQuery).toBe('Data Analyst jobs around Trichy');
    });
  });
});
