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
import { ApplicationsModule } from './applications.module';
import { PrismaModule } from '../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { RedisModule } from '../../../libs/cache/redis.module';
import { AuditModule } from '../../../libs/audit/audit.module';
import { NotificationsModule } from '../../notification-service/notifications/notifications.module';
import { AuthModule } from '../../identity-service/auth/auth.module';
import { SessionService } from '../../identity-service/auth/session/session.service';

/**
 * Applications over real HTTP: an individual applies to an organisation's
 * opening with their profile resume; the organisation's admin sees the row;
 * withdrawn applications disappear from the receiving view. The wording in
 * the answers stays exactly as shipped in production.
 */
const describeStack = describeWithDatabaseAndRedis(
  'Applications over HTTP (org post <- individual resume)',
);

const noOpOtp: OtpProvider = {
  name: 'noop-otp',
  sendEmail: jest.fn(async () => undefined),
  sendSms: jest.fn(async () => undefined),
};

const RESUME = Buffer.from('%PDF-1.4 fake resume bytes');

describeStack('Applications over HTTP (org post <- individual resume)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let redis: Redis;
  let applicant: { userId: string; token: string };
  let orgAdmin: { userId: string; token: string };
  let orgId: string;
  let postId: string;
  const userIds: string[] = [];

  const suffix = randomUUID().replace(/-/g, '').slice(0, 12);

  beforeAll(async () => {
    process.env.JWT_SECRET ||= 'applications-integration-secret';

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        PrismaModule,
        AuditModule,
        NotificationsModule,
        RedisModule,
        AuthModule,
        ApplicationsModule,
      ],
    })
      .overrideProvider(OTP_PROVIDER)
      .useValue(noOpOtp)
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();

    prisma = app.get(PrismaService);
    redis = app.get(REDIS_CLIENT);
    const sessions = app.get(SessionService);

    const createUser = async (key: string, accountType: string) => {
      const user = await prisma.user.create({
        data: {
          fullName: `Application ${key}`,
          firstName: 'Application',
          email: `${key}-${suffix}@applications.test`,
          username: `${(key + suffix).toLowerCase()}.a`,
          consentAt: new Date(),
          accountType,
          accountState: 'active',
          emailVerified: true,
        },
        select: { id: true },
      });
      userIds.push(user.id);
      const session = await sessions.createSession(user.id);
      return { userId: user.id, token: session.accessToken };
    };

    applicant = await createUser('applicant', 'individual');
    orgAdmin = await createUser('orgadmin', 'organization');

    // The applicant needs a resume (the policy that makes applying possible).
    await prisma.userResume.create({
      data: {
        userId: applicant.userId,
        fileName: 'resume.pdf',
        contentType: 'application/pdf',
        sizeBytes: RESUME.length,
        content: RESUME,
        // Scanned clean: only such a resume is ever served, to its owner or
        // to an organisation (a pending one is refused, see below).
        scanStatus: 'clean',
      },
    });

    const org = await prisma.organization.create({
      data: {
        legalName: `Application Org ${suffix}`,
        domain: `application-org-${suffix}.test`,
        orgType: 'company',
        status: 'approved',
        verified: true,
        slug: `application-org-${suffix}`,
      },
      select: { id: true },
    });
    orgId = org.id;
    await prisma.orgMember.create({
      data: { orgId, userId: orgAdmin.userId, role: 'admin', status: 'active' },
    });

    const post = await prisma.post.create({
      data: {
        accountType: 'organization',
        accountId: orgId,
        authorId: orgAdmin.userId,
        postType: 'internship_opening',
        status: 'published',
        title: 'Application Intern',
        body: 'A real internship opening for the application test.',
        details: {},
        publishedAt: new Date(),
      },
      select: { id: true },
    });
    postId = post.id;
  }, 60000);

  afterAll(async () => {
    await prisma.postApplication.deleteMany({ where: { postId } });
    await prisma.post.deleteMany({ where: { id: postId } });
    await prisma.orgMember.deleteMany({ where: { orgId } });
    await prisma.organization.deleteMany({ where: { id: orgId } });
    await prisma.userResume.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await redis.quit();
    await app.close();
  }, 60000);

  const api = () => request(app.getHttpServer());
  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

  it('applies to the post, and cannot apply twice', async () => {
    const state = await api()
      .get('/api/applications/state')
      .query({ postId })
      .set(bearer(applicant.token))
      .expect(200);
    expect(state.body).toMatchObject({ applicable: true, applied: false, hasResume: true });

    const created = await api()
      .post('/api/applications')
      .set(bearer(applicant.token))
      .send({ postId, note: 'Happy to intern.' })
      .expect(201);
    expect(created.body).toEqual({ status: 'submitted' });

    await api()
      .post('/api/applications')
      .set(bearer(applicant.token))
      .send({ postId })
      .expect(409);
  });

  it('the organisation’s admin sees the application and can download the applicant’s resume', async () => {
    const received = await api()
      .get('/api/applications/received')
      .set(bearer(orgAdmin.token))
      .expect(200);
    const rows = (received.body as { applications: { id: string; hasResume: boolean }[] }).applications;
    expect(rows).toHaveLength(1);
    expect(rows[0].hasResume).toBe(true);

    const resume = await api()
      .get(`/api/applications/${rows[0].id}/resume`)
      .set(bearer(orgAdmin.token))
      .expect(200)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(resume.body.equals(RESUME)).toBe(true);

    // A resume no malware scanner has cleared is never served to an organisation.
    await prisma.userResume.update({ where: { userId: applicant.userId }, data: { scanStatus: 'pending' } });
    await api().get(`/api/applications/${rows[0].id}/resume`).set(bearer(orgAdmin.token)).expect(409);
    await prisma.userResume.update({ where: { userId: applicant.userId }, data: { scanStatus: 'clean' } });
  });

  it('the organisation can shortlist and the applicant withdraws afterwards', async () => {
    const received = await api()
      .get('/api/applications/received')
      .set(bearer(orgAdmin.token))
      .expect(200);
    const application = (received.body as { applications: { id: string }[] }).applications[0];

    const shortlisted = await api()
      .patch(`/api/applications/${application.id}`)
      .set(bearer(orgAdmin.token))
      .send({ status: 'shortlisted' })
      .expect(200);
    expect(shortlisted.body).toMatchObject({ status: 'shortlisted' });

    const state = await api()
      .get('/api/applications/state')
      .query({ postId })
      .set(bearer(applicant.token))
      .expect(200);
    expect(state.body).toMatchObject({ applied: true, status: 'shortlisted' });

    // Withdrawn applications leave the receiving list.
    const withdraw = await api()
      .post(`/api/applications/${application.id}/withdraw`)
      .set(bearer(applicant.token))
      .expect(200);
    expect(withdraw.body).toMatchObject({ status: 'withdrawn' });

    const receivedAfter = await api()
      .get('/api/applications/received')
      .set(bearer(orgAdmin.token))
      .expect(200);
    expect((receivedAfter.body as { applications: unknown[] }).applications).toHaveLength(0);
  });

  it('an organisation account cannot apply to posts (individuals only)', async () => {
    await api()
      .post('/api/applications')
      .set(bearer(orgAdmin.token))
      .send({ postId })
      .expect(403);
  });
});
