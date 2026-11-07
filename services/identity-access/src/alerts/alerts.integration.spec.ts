/// <reference types="jest" />

import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { jest } from '@jest/globals';
import { ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { AlertMatcherService } from './alert-matcher.service';
import { AlertsService, MAX_ALERTS, MAX_EMAIL_ALERTS } from './alerts.service';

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
          publishedAt: new Date(),
          ...over,
        },
        select: { id: true },
      })
    ).id;

  const notified = () => write.mock.calls.map((c) => (c[0] as { userId: string }).userId);

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [PrismaModule],
      providers: [
        AlertsService,
        AlertMatcherService,
        AuditService,
        { provide: NotificationsService, useValue: { write, eventIdFor: (...p: string[]) => p.join('|') } },
      ],
    }).compile();
    prisma = module.get(PrismaService);
    alerts = module.get(AlertsService);
    matcher = module.get(AlertMatcherService);
  });

  afterAll(async () => {
    await module.close();
  });

  beforeEach(() => write.mockClear());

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

    it(`allows ${MAX_ALERTS} alerts and at most ${MAX_EMAIL_ALERTS} of them by email`, async () => {
      const me = await person();
      for (let i = 0; i < MAX_EMAIL_ALERTS; i += 1) {
        await alerts.create(me, { name: `Email ${i}`, conditions: { tags: [`email${i}`] }, email: true });
      }
      await expect(alerts.create(me, { name: 'One too many emails', conditions: { tags: ['more'] }, email: true })).rejects.toBeInstanceOf(ConflictException);

      for (let i = MAX_EMAIL_ALERTS; i < MAX_ALERTS; i += 1) {
        await alerts.create(me, { name: `Bell ${i}`, conditions: { tags: [`bell${i}`] } });
      }
      await expect(alerts.create(me, { name: 'Eleventh', conditions: { tags: ['eleven'] } })).rejects.toBeInstanceOf(ConflictException);
      expect((await alerts.list(me)).items).toHaveLength(MAX_ALERTS);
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
          title: 'Org people from my school',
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

    it('matches on who the author is only when they are a known adult who allows it', async () => {
      const s = await school();
      const sub = await person({ institutionId: s });
      await alerts.create(sub, { name: 'My school', conditions: { school: { me: true } } });

      const adult = await person({ institutionId: s });
      const child = await person({ institutionId: s, dateOfBirth: new Date(Date.now() - 15 * 365.25 * 86_400_000) });
      const unknown = await person({ institutionId: s, dateOfBirth: null });
      const optedOut = await person({ institutionId: s, allowAlertMatching: false });

      for (const author of [child, unknown, optedOut]) {
        await matcher.run(await publish(author));
        expect(notified()).not.toContain(sub);
      }
      await matcher.run(await publish(adult));
      expect(notified()).toContain(sub);
    });

    it('still matches what the post says when the author is a child or has opted out', async () => {
      const child = await person({ dateOfBirth: new Date(Date.now() - 15 * 365.25 * 86_400_000), allowAlertMatching: false });
      const sub = await person();
      await alerts.create(sub, { name: 'IoT', conditions: { tags: ['iot'] } });

      await matcher.run(await publish(child));
      expect(notified()).toContain(sub);
    });

    it('uses the same event id every time, so running again cannot notify twice', async () => {
      const author = await person();
      const sub = await person();
      await alerts.create(sub, { name: 'Hackathons', conditions: { postTypes: ['hackathon'] } });
      const postId = await publish(author);

      await matcher.run(postId);
      await matcher.run(postId);
      const ids = write.mock.calls.filter((c) => (c[0] as { userId: string }).userId === sub).map((c) => (c[0] as { eventId: string }).eventId);
      expect(ids).toHaveLength(2);
      expect(new Set(ids).size).toBe(1);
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
});
