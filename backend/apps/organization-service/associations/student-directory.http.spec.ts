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
import { RedisModule } from '../../../libs/cache/redis.module';
import { academicYearStart, yearOfStudy } from './associations.service';
import { AssociationsModule } from './associations.module';

const describeStack = describeWithDatabaseAndRedis('Student directory');

describe('academic year arithmetic (IST, June start)', () => {
  it('starts the academic year in June, India time', () => {
    expect(academicYearStart(new Date('2026-11-20T06:00:00Z'))).toBe(2026);
    expect(academicYearStart(new Date('2027-03-10T06:00:00Z'))).toBe(2026);
    // 31 May 19:00 UTC is already 1 June in India.
    expect(academicYearStart(new Date('2027-05-31T19:00:00Z'))).toBe(2027);
    expect(academicYearStart(new Date('2027-05-31T17:00:00Z'))).toBe(2026);
  });

  it('works out the year of study, never for alumni or an unknown year', () => {
    const now = new Date('2026-11-20T06:00:00Z');
    expect(yearOfStudy(2026, 'current_student', now)).toBe(1);
    expect(yearOfStudy(2023, 'current_student', now)).toBe(4);
    expect(yearOfStudy(2021, 'research_scholar', now)).toBe(6);
    expect(yearOfStudy(2027, 'current_student', now)).toBeNull();
    expect(yearOfStudy(2022, 'alumni', now)).toBeNull();
    expect(yearOfStudy(null, 'current_student', now)).toBeNull();
  });
});

/**
 * The Student Directory over HTTP with real rows: institution admins only,
 * their own institution only, active associations only, faculty left out,
 * suspended accounts hidden, only card fields returned; filters combine;
 * details are validated, audited and prefilled only from a public link.
 */
describeStack('Student directory (HTTP)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let sessions: SessionService;
  const suffix = randomUUID().replace(/-/g, '').slice(0, 10);
  let counter = 0;
  const thisYear = academicYearStart();

  beforeAll(async () => {
    process.env.JWT_SECRET ||= 'student-directory-integration-secret';
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        PrismaModule,
        AuditModule,
        RedisModule,
        AuthModule,
        AssociationsModule,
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

  const ADULT_DOB = new Date(Date.UTC(new Date().getUTCFullYear() - 22, 2, 10));

  const makeUser = async (name: string, opts: { accountType?: string; state?: string } = {}) => {
    const tag = `${++counter}`;
    const user = await prisma.user.create({
      data: {
        fullName: name,
        firstName: name.split(' ')[0],
        username: `sdir${tag}${suffix}`,
        email: `sdir-${tag}-${suffix}@iihub.test`,
        consentAt: new Date(),
        accountType: opts.accountType ?? 'individual',
        accountState: opts.state ?? 'active',
        emailVerified: true,
        visibility: 'public',
        dateOfBirth: opts.accountType === 'institution' ? null : ADULT_DOB,
      },
    });
    return user.id;
  };

  const token = async (userId: string) => (await sessions.createSession(userId)).accessToken;
  const as = (t: string) => ({ authorization: `Bearer ${t}` });
  const api = () => request(app.getHttpServer());

  const makeInstitution = async () => {
    const slug = `sdir-col-${++counter}-${suffix}`;
    const inst = await prisma.institution.create({
      data: { name: `Vaigai College ${counter} ${suffix}`, type: 'college', status: 'approved', verified: true, domain: `${slug}.test`, slug },
    });
    const admin = await makeUser(`Admin ${counter}`, { accountType: 'institution' });
    await prisma.institutionMember.create({
      data: { institutionId: inst.institutionId, userId: admin, role: 'admin', status: 'active' },
    });
    const cse = await prisma.institutionDepartment.create({
      data: { institutionId: inst.institutionId, code: 'CSE', name: 'Computer Science' },
    });
    const mech = await prisma.institutionDepartment.create({
      data: { institutionId: inst.institutionId, code: 'ME', name: 'Mechanical Engineering' },
    });
    const btech = await prisma.institutionCourse.create({
      data: { institutionId: inst.institutionId, departmentId: cse.id, name: 'B.Tech Artificial Intelligence', type: 'degree', duration: '4 years', level: 'ug' },
    });
    const mtech = await prisma.institutionCourse.create({
      data: { institutionId: inst.institutionId, departmentId: mech.id, name: 'M.Tech Thermal', type: 'degree', duration: '2 years', level: 'pg' },
    });
    return { id: inst.institutionId, slug, adminToken: await token(admin), cse: cse.id, mech: mech.id, btech: btech.id, mtech: mtech.id };
  };

  const associate = async (
    institutionId: string,
    userId: string,
    data: { type?: string; status?: string; departmentId?: string; courseId?: string; admissionYear?: number } = {},
  ) => {
    const status = data.status ?? 'active';
    const row = await prisma.institutionAssociation.create({
      data: {
        institutionId,
        userId,
        relationshipType: data.type ?? 'current_student',
        status,
        initiatedBy: 'student',
        ...(status === 'rejected' || status === 'withdrawn' ? { endedBy: 'institution', endedAt: new Date() } : {}),
        departmentId: data.departmentId ?? null,
        courseId: data.courseId ?? null,
        admissionYear: data.admissionYear ?? null,
      },
    });
    return row.id;
  };

  const directory = (t: string, query = '') => api().get(`/api/institution/associations/directory${query}`).set(as(t));
  const names = (body: { students: { person: { fullName: string } }[] }) => body.students.map((s) => s.person.fullName).sort();
  const details = (t: string, id: string, body: object) =>
    api().patch(`/api/institution/associations/${id}/details`).set(as(t)).send(body);

  describe('who is listed', () => {
    it('shows active students and alumni with their details, and nothing else', async () => {
      const inst = await makeInstitution();
      const asha = await makeUser('Asha Raman');
      await associate(inst.id, asha, { departmentId: inst.cse, courseId: inst.btech, admissionYear: thisYear - 1 });
      await associate(inst.id, await makeUser('Bala Alumni'), { type: 'alumni', admissionYear: thisYear - 6 });
      await associate(inst.id, await makeUser('Faculty Fathima'), { type: 'faculty' });
      await associate(inst.id, await makeUser('Pending Priya'), { status: 'pending' });
      await associate(inst.id, await makeUser('Withdrawn Wasim'), { status: 'withdrawn' });
      await associate(inst.id, await makeUser('Suspended Suresh', { state: 'suspended' }));

      const res = await directory(inst.adminToken).expect(200);
      expect(names(res.body)).toEqual(['Asha Raman', 'Bala Alumni']);
      const card = res.body.students.find((s: { person: { userId: string } }) => s.person.userId === asha);
      expect(card).toEqual({
        id: expect.any(String),
        relationshipType: 'current_student',
        person: { userId: asha, fullName: 'Asha Raman', username: expect.any(String), avatarUrl: null, verified: false },
        department: { id: inst.cse, name: 'Computer Science' },
        course: { id: inst.btech, name: 'B.Tech Artificial Intelligence' },
        admissionYear: thisYear - 1,
        yearOfStudy: 2,
      });
      // Alumni have no year of study.
      expect(res.body.students.find((s: { relationshipType: string }) => s.relationshipType === 'alumni').yearOfStudy).toBeNull();
      // No email, phone, date of birth or account state reaches the card.
      expect(JSON.stringify(res.body)).not.toMatch(/email|phone|dateOfBirth|accountState/);
    });

    it('is for institution admins only, and only for their own institution', async () => {
      const mine = await makeInstitution();
      const other = await makeInstitution();
      const stranger = await makeUser('Other College Student');
      await associate(other.id, stranger);

      expect((await directory(mine.adminToken).expect(200)).body.students).toEqual([]);
      const person = await makeUser('Plain Person');
      await directory(await token(person)).expect(403);
      await api().get('/api/institution/associations/directory').expect(401);
    });
  });

  describe('filters', () => {
    it('combine department, academic year, alumni and search, done on the server', async () => {
      const inst = await makeInstitution();
      await associate(inst.id, await makeUser('Karthik First'), { departmentId: inst.cse, admissionYear: thisYear });
      await associate(inst.id, await makeUser('Divya Third'), { departmentId: inst.cse, courseId: inst.btech, admissionYear: thisYear - 2 });
      await associate(inst.id, await makeUser('Mani Mech'), { departmentId: inst.mech, courseId: inst.mtech, admissionYear: thisYear });
      await associate(inst.id, await makeUser('Old Alumna'), { type: 'alumni', departmentId: inst.cse, admissionYear: thisYear });

      expect(names((await directory(inst.adminToken, `?department=${inst.cse}`).expect(200)).body)).toEqual([
        'Divya Third',
        'Karthik First',
        'Old Alumna',
      ]);
      // First year never includes alumni, even with this year's admission year.
      expect(names((await directory(inst.adminToken, '?year=1').expect(200)).body)).toEqual(['Karthik First', 'Mani Mech']);
      expect(names((await directory(inst.adminToken, '?year=3').expect(200)).body)).toEqual(['Divya Third']);
      expect(names((await directory(inst.adminToken, '?year=alumni').expect(200)).body)).toEqual(['Old Alumna']);
      expect(names((await directory(inst.adminToken, `?department=${inst.cse}&year=1`).expect(200)).body)).toEqual(['Karthik First']);
      // Search: name (any case), department name and course name.
      expect(names((await directory(inst.adminToken, '?q=karTHIK').expect(200)).body)).toEqual(['Karthik First']);
      expect(names((await directory(inst.adminToken, '?q=mechanical').expect(200)).body)).toEqual(['Mani Mech']);
      expect(names((await directory(inst.adminToken, '?q=artificial').expect(200)).body)).toEqual(['Divya Third']);
      expect(names((await directory(inst.adminToken, `?q=divya&department=${inst.mech}`).expect(200)).body)).toEqual([]);
    });

    it('refuses bad filters and pages with a keyset cursor under a hard limit', async () => {
      const inst = await makeInstitution();
      for (let i = 0; i < 3; i += 1) await associate(inst.id, await makeUser(`Paged ${i}`));
      await directory(inst.adminToken, '?year=5').expect(400);
      await directory(inst.adminToken, '?department=not-a-uuid').expect(400);
      await directory(inst.adminToken, `?q=${'x'.repeat(81)}`).expect(400);
      await directory(inst.adminToken, '?limit=51').expect(400);

      const first = await directory(inst.adminToken, '?limit=2').expect(200);
      expect(first.body.students).toHaveLength(2);
      expect(first.body.nextCursor).toEqual(expect.any(String));
      const second = await directory(inst.adminToken, `?limit=2&cursor=${first.body.nextCursor}`).expect(200);
      expect(second.body.students).toHaveLength(1);
      expect(second.body.nextCursor).toBeNull();
      const seen = [...first.body.students, ...second.body.students].map((s: { id: string }) => s.id);
      expect(new Set(seen).size).toBe(3);
    });
  });

  describe('details', () => {
    it('a course fills in its department; the change is audited once', async () => {
      const inst = await makeInstitution();
      const id = await associate(inst.id, await makeUser('Edit Me'));

      const res = await details(inst.adminToken, id, { courseId: inst.btech, admissionYear: thisYear }).expect(200);
      expect(res.body.association).toMatchObject({
        department: { id: inst.cse },
        course: { id: inst.btech },
        admissionYear: thisYear,
        yearOfStudy: 1,
      });
      // The same change again: no error, no second audit row.
      await details(inst.adminToken, id, { courseId: inst.btech, admissionYear: thisYear }).expect(200);
      const audits = await prisma.auditLog.findMany({
        where: { entityType: 'institution_association', entityId: id, action: 'association_details_change' },
        select: { newValue: true },
      });
      expect(audits).toHaveLength(1);
      expect(audits[0].newValue).toEqual({ departmentId: inst.cse, courseId: inst.btech, admissionYear: thisYear });

      // A new department drops the course from the old one; null clears the year.
      const moved = await details(inst.adminToken, id, { departmentId: inst.mech, admissionYear: null }).expect(200);
      expect(moved.body.association).toMatchObject({ department: { id: inst.mech }, course: null, admissionYear: null });
    });

    it('refuses another institution\'s ids, a mismatched course, bad years and closed rows', async () => {
      const inst = await makeInstitution();
      const other = await makeInstitution();
      const id = await associate(inst.id, await makeUser('Careful Edit'));

      await details(inst.adminToken, id, {}).expect(400);
      await details(inst.adminToken, id, { departmentId: other.cse }).expect(400);
      await details(inst.adminToken, id, { courseId: other.btech }).expect(400);
      await details(inst.adminToken, id, { departmentId: inst.mech, courseId: inst.btech }).expect(400);
      await details(inst.adminToken, id, { admissionYear: 1900 }).expect(400);
      await details(inst.adminToken, id, { admissionYear: thisYear + 2 }).expect(400);
      await details(inst.adminToken, id, { admissionYear: 2020.5 }).expect(400);
      await details(inst.adminToken, id, { email: 'x@y.z' }).expect(400);
      // Another institution's admin cannot reach this row.
      await details(other.adminToken, id, { admissionYear: thisYear }).expect(404);
      // Only active rows have details.
      const pending = await associate(inst.id, await makeUser('Not Yet'), { status: 'pending' });
      await details(inst.adminToken, pending, { admissionYear: thisYear }).expect(409);
    });

    it('approving prefills the admission year from a public People link only', async () => {
      const inst = await makeInstitution();
      const link = async (userId: string, isPublic: boolean) =>
        prisma.orgAffiliation.create({
          data: {
            accountType: 'institution',
            accountId: inst.id,
            userId,
            relation: 'student',
            current: true,
            startYear: thisYear - 1,
            isPublic,
            listableFrom: new Date(Date.UTC(ADULT_DOB.getUTCFullYear() + 18, 2, 10)),
          },
        });
      const open = await makeUser('Public Link');
      const hidden = await makeUser('Private Link');
      await link(open, true);
      await link(hidden, false);
      const openId = await associate(inst.id, open, { status: 'pending' });
      const hiddenId = await associate(inst.id, hidden, { status: 'pending' });

      await api().post(`/api/institution/associations/${openId}/approve`).set(as(inst.adminToken)).expect(200);
      await api().post(`/api/institution/associations/${hiddenId}/approve`).set(as(inst.adminToken)).expect(200);

      const rows = await prisma.institutionAssociation.findMany({
        where: { id: { in: [openId, hiddenId] } },
        select: { id: true, admissionYear: true },
      });
      expect(rows.find((r) => r.id === openId)?.admissionYear).toBe(thisYear - 1);
      expect(rows.find((r) => r.id === hiddenId)?.admissionYear).toBeNull();
    });
  });
});
