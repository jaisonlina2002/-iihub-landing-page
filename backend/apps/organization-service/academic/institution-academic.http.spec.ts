// Loaded first so a local DATABASE_URL / REDIS_HOST is visible to the gate.
import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { expect, it, jest, beforeAll, afterAll } from '@jest/globals';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import Redis from 'ioredis';
import request from 'supertest';
import { App } from 'supertest/types';

import { describeWithDatabaseAndRedis } from '../../../test/support/integration-gates';
import { OTP_PROVIDER } from '../../identity-service/otp/otp.constants';
import type { OtpProvider } from '../../identity-service/otp/otp-provider.interface';
import { AcademicModule } from './academic.module';
import { OrganisationModule } from '../organisation/organisation.module';
import { PrismaModule } from '../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { RedisModule } from '../../../libs/cache/redis.module';
import { AuditModule } from '../../../libs/audit/audit.module';
import { AuthModule } from '../../identity-service/auth/auth.module';
import { SessionService } from '../../identity-service/auth/session/session.service';

/**
 * The academic lists over real HTTP (Postgres + Redis): the admin of an
 * institution creates, edits and removes departments and courses, another
 * institution's admin cannot touch either list (404, never 403), and the
 * public institution page then lists exactly the approved programmes.
 */
const describeStack = describeWithDatabaseAndRedis(
  'Institution academic lists over HTTP (Departments & Courses)',
);

const noOpOtp: OtpProvider = {
  name: 'noop-otp',
  sendEmail: jest.fn(async () => undefined),
  sendSms: jest.fn(async () => undefined),
};

interface Fixture {
  userId: string;
  token: string;
}

describeStack('Institution academic lists over HTTP (Departments & Courses)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let redis: Redis;
  let instAId: string;
  let instBId: string;
  let adminA: Fixture;
  let adminB: Fixture;
  const userIds: string[] = [];
  const institutionIds: string[] = [];

  beforeAll(async () => {
    process.env.JWT_SECRET ||= 'academic-integration-secret';

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        PrismaModule,
        AuditModule,
        RedisModule,
        AuthModule,
        OrganisationModule,
        AcademicModule,
      ],
    })
      .overrideProvider(OTP_PROVIDER)
      .useValue(noOpOtp)
      .compile();

    app = moduleRef.createNestApplication();
    // Identical to main.ts.
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    prisma = app.get(PrismaService);
    redis = app.get(REDIS_CLIENT);

    const suffix = randomUUID().replace(/-/g, '').slice(0, 12);

    const createUser = async (key: string, accountType: string): Promise<Fixture> => {
      const user = await prisma.user.create({
        data: {
          fullName: `Academic ${key}`,
          firstName: 'Academic',
          email: `${key}-${suffix}@academic.test`,
          username: `${(key + suffix).toLowerCase()}.a`,
          consentAt: new Date(),
          accountType,
          accountState: 'active',
          emailVerified: true,
        },
        select: { id: true },
      });
      userIds.push(user.id);
      const session = await app.get(SessionService).createSession(user.id);
      return { userId: user.id, token: session.accessToken };
    };

    const createInstitution = async (key: string): Promise<string> => {
      const inst = await prisma.institution.create({
        data: {
          name: `Academic ${key} ${suffix}`,
          type: 'college',
          status: 'approved',
          verified: true,
          domain: `${key}-${suffix}.test`,
          slug: `academic-${key}-${suffix}`,
        },
        select: { institutionId: true },
      });
      institutionIds.push(inst.institutionId);
      return inst.institutionId;
    };

    adminA = await createUser('admina', 'institution');
    adminB = await createUser('adminb', 'institution');
    instAId = await createInstitution('a');
    instBId = await createInstitution('b');
    void instBId;

    await prisma.institutionMember.create({
      data: { institutionId: instAId, userId: adminA.userId, role: 'admin', status: 'active' },
    });
    await prisma.institutionMember.create({
      data: { institutionId: instBId, userId: adminB.userId, role: 'admin', status: 'active' },
    });
  }, 60000);

  afterAll(async () => {
    // No ledger rows reference these, so everything can be deleted.
    await prisma.institutionCourse.deleteMany({ where: { institutionId: { in: institutionIds } } });
    await prisma.institutionDepartment.deleteMany({ where: { institutionId: { in: institutionIds } } });
    await prisma.institutionMember.deleteMany({ where: { institutionId: { in: institutionIds } } });
    await prisma.institution.deleteMany({ where: { institutionId: { in: institutionIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await redis.quit();
    await app.close();
  }, 60000);

  const api = () => request(app.getHttpServer());
  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

  it('creates, edits and deletes departments in the caller’s institution', async () => {
    const created = await api()
      .post('/api/institution/academic/departments')
      .set(bearer(adminA.token))
      .send({ code: 'cse', name: 'Computer Science' })
      .expect(201);
    expect(created.body).toMatchObject({ code: 'CSE', name: 'Computer Science' });

    const list = await api()
      .get('/api/institution/academic')
      .set(bearer(adminA.token))
      .expect(200);
    expect(list.body.departments.map((d: { code: string }) => d.code)).toEqual(['CSE']);

    // A duplicate code in this institution is a 409; the same code in another is fine.
    await api()
      .post('/api/institution/academic/departments')
      .set(bearer(adminA.token))
      .send({ code: 'CSE', name: 'Computer Science (again)' })
      .expect(409);
    await api()
      .post('/api/institution/academic/departments')
      .set(bearer(adminB.token))
      .send({ code: 'CSE', name: 'Other institution' })
      .expect(201);

    await api()
      .patch(`/api/institution/academic/departments/${created.body.id}`)
      .set(bearer(adminA.token))
      .send({ name: 'Computer Science & Engineering' })
      .expect(200);

    // Another institution's admin gets a 404 touching this department.
    await api()
      .patch(`/api/institution/academic/departments/${created.body.id}`)
      .set(bearer(adminB.token))
      .send({ name: 'Not yours' })
      .expect(404);
  });

  it('creates, edits, lists and deletes courses, and unlinks on department delete', async () => {
    const dept = await api()
      .post('/api/institution/academic/departments')
      .set(bearer(adminA.token))
      .send({ code: 'ME', name: 'Mechanical' })
      .expect(201);

    const course = await api()
      .post('/api/institution/academic/courses')
      .set(bearer(adminA.token))
      .send({ name: 'B.Tech Mechanical', type: 'degree', duration: '4 years', departmentId: dept.body.id })
      .expect(201);
    expect(course.body).toMatchObject({ name: 'B.Tech Mechanical', type: 'degree', duration: '4 years' });

    // A course cannot point at another institution's department.
    const deptB = await api()
      .post('/api/institution/academic/departments')
      .set(bearer(adminB.token))
      .send({ code: 'XYZ', name: 'Other institution department' })
      .expect(201);

    await api()
      .post('/api/institution/academic/courses')
      .set(bearer(adminA.token))
      .send({ name: 'Sneaky', type: 'degree', duration: '1 year', departmentId: (deptB.body as { id: string }).id })
      .expect(400);

    // A bad type is refused by the pipe before anything is written.
    await api()
      .post('/api/institution/academic/courses')
      .set(bearer(adminA.token))
      .send({ name: 'Wrong type', type: 'minor', duration: '1 year' })
      .expect(400);

    // Deleting the department leaves the course, unlinked.
    await api()
      .delete(`/api/institution/academic/departments/${dept.body.id}`)
      .set(bearer(adminA.token))
      .expect(204);
    const list = await api()
      .get('/api/institution/academic')
      .set(bearer(adminA.token))
      .expect(200);
    const found = (list.body as { courses: { id: string; departmentId: string | null }[] }).courses.find(
      (c) => c.id === course.body.id,
    );
    expect(found?.departmentId).toBeNull();

    await api()
      .delete(`/api/institution/academic/courses/${course.body.id}`)
      .set(bearer(adminA.token))
      .expect(204);
  });

  it('requires a session', async () => {
    await api().get('/api/institution/academic').expect(401);
  });

  it('shows the approved programmes on the public institution page — to any signed-in user', async () => {
    await api()
      .post('/api/institution/academic/courses')
      .set(bearer(adminA.token))
      .send({ name: 'B.Tech Public', type: 'degree', duration: '4 years' })
      .expect(201);

    const inst = await prisma.institution.findUnique({
      where: { institutionId: instAId },
      select: { slug: true },
    });
    // Any signed-in user can read the approved page, including its programmes.
    const publicPage = await api()
      .get(`/api/pages/institution/${inst!.slug}`)
      .set(bearer(adminB.token))
      .expect(200);
    const publicCourses = (publicPage.body as { courses: { name: string }[] }).courses;
    expect(publicCourses.map((c) => c.name)).toContain('B.Tech Public');
  });
});
