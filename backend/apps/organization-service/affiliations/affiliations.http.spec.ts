// Loaded first so a local DATABASE_URL / REDIS_HOST is visible to the gate.
import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';

import { describeWithDatabaseAndRedis } from '../../../test/support/integration-gates';
import { AuditModule } from '../../../libs/audit/audit.module';
import { AuthModule } from '../../identity-service/auth/auth.module';
import { SessionService } from '../../identity-service/auth/session/session.service';
import { PrismaModule } from '../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { ProfileModule } from '../../profile-service/profile/profile.module';
import { RedisModule } from '../../../libs/cache/redis.module';
import { AffiliationsModule } from './affiliations.module';

const describeStack = describeWithDatabaseAndRedis('People on pages');

/**
 * LinkedIn-style links over HTTP with real rows: a person picks a page in
 * their profile, shows on its People tab at once, private profiles are counted
 * but never listed, and the page admin can remove a false claim for good.
 */
describeStack('People on pages (HTTP)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let sessions: SessionService;
  const suffix = randomUUID().replace(/-/g, '').slice(0, 10);
  let counter = 0;

  beforeAll(async () => {
    process.env.JWT_SECRET ||= 'affiliations-integration-secret';
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        PrismaModule,
        AuditModule,
        RedisModule,
        AuthModule,
        ProfileModule,
        AffiliationsModule,
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    prisma = app.get(PrismaService);
    sessions = app.get(SessionService);
  }, 60000);

  afterAll(async () => {
    await app.close();
  });

  /** An adult (30) unless told otherwise: under-18s and unknown ages are never listed. */
  const ADULT_DOB = new Date(Date.UTC(new Date().getUTCFullYear() - 30, 0, 15));
  const makeUser = async (
    accountType = 'individual',
    visibility = 'public',
    dateOfBirth: Date | null = ADULT_DOB,
  ) => {
    const tag = `${++counter}`;
    const user = await prisma.user.create({
      data: {
        fullName: `Person ${tag}`,
        firstName: 'Person',
        username: `aff${tag}${suffix}`,
        email: `aff-${tag}-${suffix}@iihub.test`,
        consentAt: new Date(),
        accountType,
        accountState: 'active',
        emailVerified: true,
        visibility,
        dateOfBirth,
      },
    });
    return user.id;
  };

  const makeOrg = async (status = 'approved') => {
    const slug = `aff-org-${++counter}-${suffix}`;
    const org = await prisma.organization.create({
      data: { legalName: `Zentrix Labs ${counter} ${suffix}`, domain: `${slug}.example`, orgType: 'startup', status, slug },
    });
    const admin = await makeUser('organization');
    await prisma.orgMember.create({ data: { orgId: org.id, userId: admin, role: 'admin', status: 'active' } });
    return { id: org.id, slug, admin, name: org.legalName };
  };

  const makeInstitution = async () => {
    const slug = `aff-col-${++counter}-${suffix}`;
    const inst = await prisma.institution.create({
      data: { name: `Kaveri College ${counter} ${suffix}`, type: 'college', status: 'approved', slug },
    });
    const admin = await makeUser('institution');
    await prisma.institutionMember.create({
      data: { institutionId: inst.institutionId, userId: admin, role: 'admin', status: 'active' },
    });
    return { id: inst.institutionId, slug, admin, name: inst.name };
  };

  const token = async (userId: string) => (await sessions.createSession(userId)).accessToken;
  const as = (t: string) => ({ authorization: `Bearer ${t}` });
  const api = () => request(app.getHttpServer());

  const saveStep2 = (t: string, body: Record<string, unknown>) =>
    api().put('/api/profile/setup/step-2').set(as(t)).send(body);
  const people = (t: string, kind: string, slug: string, query = '') =>
    api().get(`/api/affiliations/pages/${kind}/${slug}/people${query}`).set(as(t));

  const job = (org: { id: string; name: string }, extra: Record<string, unknown> = {}) => ({
    organisation: org.name,
    organizationId: org.id,
    title: 'Firmware Engineer',
    startYear: 2024,
    ...extra,
  });

  describe('picking a page', () => {
    it('finds approved organisations and institutions by name, never pending ones', async () => {
      const org = await makeOrg();
      const pending = await makeOrg('pending_approval');
      const inst = await makeInstitution();
      const me = await token(await makeUser());

      const res = await api().get(`/api/affiliations/pages?q=${encodeURIComponent(suffix)}`).set(as(me)).expect(200);
      const ids = res.body.pages.map((p: { id: string }) => p.id);
      expect(ids).toEqual(expect.arrayContaining([org.id, inst.id]));
      expect(ids).not.toContain(pending.id);

      const onlyColleges = await api().get(`/api/affiliations/pages?q=${suffix}&kind=institution`).set(as(me)).expect(200);
      expect(onlyColleges.body.pages.every((p: { kind: string }) => p.kind === 'institution')).toBe(true);

      await api().get('/api/affiliations/pages?q=a').set(as(me)).expect(400);
      await api().get(`/api/affiliations/pages?q=${suffix}`).expect(401);
    });
  });

  describe('linking from the profile', () => {
    it('a saved experience shows the person on the page at once, current first', async () => {
      const org = await makeOrg();
      const me = await makeUser();
      const t = await token(me);

      const saved = await saveStep2(t, { experience: [job(org)] }).expect(200);
      expect(saved.body.experience[0]).toMatchObject({
        organizationId: org.id,
        page: { kind: 'organization', slug: org.slug, name: org.name },
      });

      const tab = await people(t, 'organization', org.slug).expect(200);
      expect(tab.body.counts).toEqual({ current: 1, past: 0 });
      expect(tab.body.people).toEqual([
        expect.objectContaining({ userId: me, relation: 'employee', title: 'Firmware Engineer', current: true }),
      ]);

      // Linking is the person's own choice, audited with ids only.
      expect(
        await prisma.auditLog.findMany({
          where: { actorId: me, action: 'affiliation_link', entityId: org.id },
          select: { entityType: true, newValue: true },
        }),
      ).toEqual([{ entityType: 'organization', newValue: { relation: 'employee', current: true } }]);

      // Leaving: an end year makes it past; removing the entry unlinks.
      await saveStep2(t, { experience: [job(org, { endYear: 2025 })] }).expect(200);
      expect((await people(t, 'organization', org.slug).expect(200)).body.counts).toEqual({ current: 0, past: 1 });
      await saveStep2(t, { experience: [] }).expect(200);
      const after = await people(t, 'organization', org.slug).expect(200);
      expect(after.body.counts).toEqual({ current: 0, past: 0 });
      expect(after.body.people).toEqual([]);
      expect(await prisma.auditLog.count({ where: { actorId: me, action: 'affiliation_unlink', entityId: org.id } })).toBe(1);
    });

    it('education links a student; a finished course makes them alumni', async () => {
      const inst = await makeInstitution();
      const student = await makeUser();
      const alum = await makeUser();
      const year = new Date().getFullYear();

      await saveStep2(await token(student), {
        education: [{ institution: inst.name, institutionId: inst.id, level: 'bachelor', degree: 'B.E. ECE', startYear: year - 1, endYear: year + 2 }],
      }).expect(200);
      await saveStep2(await token(alum), {
        education: [{ institution: inst.name, institutionId: inst.id, level: 'bachelor', degree: 'B.Sc', startYear: 2015, endYear: 2018 }],
      }).expect(200);

      const tab = await people(await token(student), 'institution', inst.slug).expect(200);
      expect(tab.body.counts).toEqual({ current: 1, past: 1 });
      expect(tab.body.people.map((p: { userId: string; current: boolean }) => [p.userId, p.current])).toEqual([
        [student, true],
        [alum, false],
      ]);
      expect(tab.body.people[0]).toMatchObject({ relation: 'student', title: 'B.E. ECE' });
    });

    it('counts a private profile but never lists it, and follows a visibility change', async () => {
      const org = await makeOrg();
      const hidden = await makeUser('individual', 'private');
      await saveStep2(await token(hidden), { experience: [job(org)] }).expect(200);
      const viewer = await token(await makeUser());

      const tab = await people(viewer, 'organization', org.slug).expect(200);
      expect(tab.body.counts.current).toBe(1);
      expect(tab.body.people).toEqual([]);

      await prisma.user.update({ where: { id: hidden }, data: { visibility: 'public' } });
      expect((await people(viewer, 'organization', org.slug).expect(200)).body.people).toHaveLength(1);
    });

    it('refuses unknown or unapproved pages and an entry linked to both kinds', async () => {
      const t = await token(await makeUser());
      const pending = await makeOrg('pending_approval');
      const inst = await makeInstitution();

      await saveStep2(t, { experience: [{ organisation: 'X', organizationId: randomUUID(), title: 'Dev' }] }).expect(400);
      await saveStep2(t, { experience: [{ organisation: 'X', organizationId: pending.id, title: 'Dev' }] }).expect(400);
      await saveStep2(t, {
        experience: [{ organisation: 'X', organizationId: pending.id, institutionId: inst.id, title: 'Dev' }],
      }).expect(400);
      await saveStep2(t, { experience: [{ organisation: 'X', organizationId: 'not-a-uuid', title: 'Dev' }] }).expect(400);
    });

    it('pages the People tab by cursor with no gaps or repeats', async () => {
      const org = await makeOrg();
      const ids: string[] = [];
      for (let i = 0; i < 3; i += 1) {
        const id = await makeUser();
        ids.push(id);
        await saveStep2(await token(id), { experience: [job(org, i === 2 ? { endYear: 2025 } : {})] }).expect(200);
      }
      const t = await token(ids[0]);

      const first = await people(t, 'organization', org.slug, '?limit=2').expect(200);
      expect(first.body.people).toHaveLength(2);
      expect(first.body.people.every((p: { current: boolean }) => p.current)).toBe(true);
      const second = await people(t, 'organization', org.slug, `?limit=2&cursor=${first.body.nextCursor}`).expect(200);
      expect(second.body.people).toHaveLength(1);
      expect(second.body.people[0]).toMatchObject({ userId: ids[2], current: false });
      expect(second.body.nextCursor).toBeNull();

      await people(t, 'organization', org.slug, '?cursor=garbage').expect(400);
      await people(t, 'organization', 'no-such-page').expect(404);
      await people(t, 'individual', org.slug).expect(404);
      await api().get(`/api/affiliations/pages/organization/${org.slug}/people`).expect(401);
    });
  });

  describe('children and unknown ages (privacy baseline rule 5)', () => {
    it('counts but never lists an under-18 or a person whose age is unknown, even to the admin', async () => {
      const inst = await makeInstitution();
      const year = new Date().getUTCFullYear();
      const child = await makeUser('individual', 'public', new Date(Date.UTC(year - 15, 5, 1)));
      const unknown = await makeUser('individual', 'public', null);
      const adult = await makeUser();
      for (const id of [child, unknown, adult]) {
        await saveStep2(await token(id), {
          education: [{ institution: inst.name, institutionId: inst.id, level: 'higher_secondary', startYear: year - 1 }],
        }).expect(200);
      }

      const tab = await people(await token(adult), 'institution', inst.slug).expect(200);
      expect(tab.body.counts.current).toBe(3);
      expect(tab.body.people.map((p: { userId: string }) => p.userId)).toEqual([adult]);

      const admin = await api().get('/api/org/people').set(as(await token(inst.admin))).expect(200);
      expect(admin.body.people.map((p: { userId: string }) => p.userId)).toEqual([adult]);
      // A hidden person cannot be targeted by id either.
      await api().delete(`/api/org/people/${child}`).set(as(await token(inst.admin))).expect(404);
    });

    it('lists a person from their 18th birthday, and stops when the date of birth says otherwise', async () => {
      const org = await makeOrg();
      const now = new Date();
      const eighteenToday = new Date(Date.UTC(now.getUTCFullYear() - 18, now.getUTCMonth(), now.getUTCDate()));
      const person = await makeUser('individual', 'public', eighteenToday);
      const t = await token(person);
      await saveStep2(t, { experience: [job(org)] }).expect(200);
      expect((await people(t, 'organization', org.slug).expect(200)).body.people).toHaveLength(1);

      // A corrected date of birth (support) follows through the trigger at once.
      await prisma.user.update({ where: { id: person }, data: { dateOfBirth: new Date(Date.UTC(now.getUTCFullYear() - 16, 0, 1)) } });
      expect((await people(t, 'organization', org.slug).expect(200)).body.people).toEqual([]);
    });
  });

  describe('the page admin', () => {
    it('sees only listable people, never private profiles, and says how many are counted', async () => {
      const org = await makeOrg();
      const hidden = await makeUser('individual', 'private');
      const shown = await makeUser();
      await saveStep2(await token(hidden), { experience: [job(org)] }).expect(200);
      await saveStep2(await token(shown), { experience: [job(org)] }).expect(200);

      const list = await api().get('/api/org/people').set(as(await token(org.admin))).expect(200);
      expect(list.body.counts.current).toBe(2);
      expect(list.body.people.map((p: { userId: string }) => p.userId)).toEqual([shown]);
      expect(list.body.people[0]).not.toHaveProperty('publicProfile');
    });

    it('can remove a false claim for good', async () => {
      const org = await makeOrg();
      const faker = await makeUser();
      const fakerToken = await token(faker);
      await saveStep2(fakerToken, { experience: [job(org)] }).expect(200);
      const admin = await token(org.admin);

      const list = await api().get('/api/org/people').set(as(admin)).expect(200);
      expect(list.body.people).toEqual([expect.objectContaining({ userId: faker })]);

      await api().delete(`/api/org/people/${faker}`).set(as(admin)).expect(200, { removed: true });

      expect((await api().get('/api/org/people').set(as(admin)).expect(200)).body).toMatchObject({
        people: [],
        counts: { current: 0, past: 0 },
      });
      // The profile keeps the entry as plain text.
      const setup = await api().get('/api/profile/setup').set(as(fakerToken)).expect(200);
      expect(setup.body.experience[0]).toMatchObject({ organisation: org.name, organizationId: null, page: null });
      // Saving the link again does not bring them back.
      await saveStep2(fakerToken, { experience: [job(org)] }).expect(200);
      expect((await api().get('/api/org/people').set(as(admin)).expect(200)).body.people).toEqual([]);

      const audit = await prisma.auditLog.findMany({
        where: { actorId: org.admin, action: 'affiliation_remove', entityId: org.id },
      });
      expect(audit).toHaveLength(1);
      // Ids only: no name or title in the log.
      expect(audit[0].oldValue).toEqual({ userId: faker, relation: 'employee' });

      await api().delete(`/api/org/people/${faker}`).set(as(admin)).expect(404);
    });

    it('cannot touch another page\'s people, and individuals have no admin routes', async () => {
      const mine = await makeOrg();
      const theirs = await makeOrg();
      const person = await makeUser();
      await saveStep2(await token(person), { experience: [job(theirs)] }).expect(200);

      await api().delete(`/api/org/people/${person}`).set(as(await token(mine.admin))).expect(404);
      expect((await people(await token(person), 'organization', theirs.slug).expect(200)).body.counts.current).toBe(1);

      const individual = await token(person);
      await api().get('/api/org/people').set(as(individual)).expect(403);
      await api().delete(`/api/org/people/${person}`).set(as(individual)).expect(403);
      await api().delete('/api/org/people/not-a-uuid').set(as(await token(mine.admin))).expect(400);
    });
  });
});
