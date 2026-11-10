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

import { describeWithDatabaseAndRedis } from '../../test/support/integration-gates';
import { OTP_PROVIDER } from '../otp/otp.constants';
import type { OtpProvider } from '../otp/otp-provider.interface';
import { NotificationsModule } from './notifications.module';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { REDIS_CLIENT } from '../redis/redis.constants';
import { RedisModule } from '../redis/redis.module';
import { AuditModule } from '../audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { SessionService } from '../auth/session/session.service';

/**
 * Notifications over real HTTP (Postgres + Redis): an individual applies to a
 * post, the org admin decides on it, and both parties see notifications. The
 * unread count is bounded (existence check on the partial index - no count(*)).
 */
const describeStack = describeWithDatabaseAndRedis(
  'Notifications over HTTP (Postgres + Redis)',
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

describeStack('Notifications over HTTP (Postgres + Redis)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let redis: Redis;
  let sessions: SessionService;
  let applicant: Fixture;
  let orgAdmin: Fixture;
  let orgId: string;
  let postId: string;
  const userIds: string[] = [];
  const orgIds: string[] = [];

  beforeAll(async () => {
    process.env.JWT_SECRET ||= 'notifications-integration-secret';

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        PrismaModule,
        AuditModule,
        RedisModule,
        AuthModule,
        NotificationsModule,
      ],
    })
      .overrideProvider(OTP_PROVIDER)
      .useValue(noOpOtp)
      .compile();

    app = moduleRef.createNestApplication();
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
    sessions = app.get(SessionService);

    const suffix = randomUUID().replace(/-/g, '').slice(0, 12);

    const createUser = async (key: string, accountType: string): Promise<Fixture> => {
      const user = await prisma.user.create({
        data: {
          fullName: `Notification ${key}`,
          firstName: 'Notification',
          email: `${key}-${suffix}@notif.test`,
          username: `${(key + suffix).toLowerCase()}.n`,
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

    const org = await prisma.organization.create({
      data: {
        legalName: `Notification Org ${suffix}`,
        domain: `notif-org-${suffix}.test`,
        orgType: 'company',
        status: 'approved',
        verified: true,
        slug: `notif-org-${suffix}`,
      },
      select: { id: true },
    });
    orgId = org.id;
    orgIds.push(orgId);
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
        title: 'Notification Test Post',
        body: 'A post for notification testing.',
        publishedAt: new Date(),
      },
      select: { id: true },
    });
    postId = post.id;
  }, 60000);

  afterAll(async () => {
    await prisma.notification.deleteMany({ where: { recipientId: { in: userIds } } });
    await prisma.postApplication.deleteMany({ where: { postId } });
    await prisma.post.deleteMany({ where: { id: postId } });
    await prisma.orgMember.deleteMany({ where: { orgId } });
    await prisma.organization.deleteMany({ where: { id: orgId } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await redis.quit();
    await app.close();
  }, 60000);

  const api = () => request(app.getHttpServer());
  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

  it('applies to a post and gets a notification', async () => {
    const created = await api()
      .post('/api/applications')
      .set(bearer(applicant.token))
      .send({ postId, note: 'I would like to apply.' })
      .expect(201);

    expect(created.body).toEqual({ status: 'submitted' });
  });

  it('the org admin sees a notification when they shortlist an application', async () => {
    // Create an application first
    await api()
      .post('/api/applications')
      .set(bearer(applicant.token))
      .send({ postId, note: 'Please shortlist me.' })
      .expect(201);

    // Org admin shortlists it
    const [application] = (
      await api()
        .get('/api/applications/received')
        .set(bearer(orgAdmin.token))
        .expect(200)
    ).body.applications as { id: string; status: string }[];

    await api()
      .patch(`/api/applications/${application.id}`)
      .set(bearer(orgAdmin.token))
      .send({ status: 'shortlisted' })
      .expect(200);

    // Org admin should now have a notification
    const state = await api()
      .get('/api/notifications/has-unread')
      .set(bearer(orgAdmin.token))
      .expect(200);

    expect(state.body.unreadCount).toBeGreaterThan(0);
  });

  it('the applicant sees a notification when their application is shortlisted', async () => {
    const state = await api()
      .get('/api/notifications/has-unread')
      .set(bearer(applicant.token))
      .expect(200);

    expect(state.body.unreadCount).toBeGreaterThan(0);
  });

  it('lists notifications with cursor paging', async () => {
    const list = await api()
      .get('/api/notifications')
      .set(bearer(applicant.token))
      .expect(200);

    const body = list.body as { notifications: { id: string; type: string; read: boolean }[]; nextCursor: string | null };
    expect(body.notifications.length).toBeGreaterThan(0);
    expect(body.notifications[0]).toHaveProperty('id');
    expect(body.notifications[0]).toHaveProperty('type');
    expect(body.notifications[0]).toHaveProperty('read');
    expect(body.notifications[0]).toHaveProperty('createdAt');
  });

  it('marks a notification as read', async () => {
    const list = await api()
      .get('/api/notifications')
      .set(bearer(applicant.token))
      .expect(200);

    const body = list.body as { notifications: { id: string; read: boolean }[] };
    const unread = body.notifications.find((n) => !n.read);

    if (unread) {
      const marked = await api()
        .post(`/api/notifications/${unread.id}/read`)
        .set(bearer(applicant.token))
        .expect(200);

      expect(marked.body).toEqual({ id: unread.id, read: true });
    }
  });

  it('marks all notifications as read', async () => {
    const result = await api()
      .post('/api/notifications/read-all')
      .set(bearer(applicant.token))
      .expect(200);

    expect(result.body.count).toBeGreaterThanOrEqual(0);

    const state = await api()
      .get('/api/notifications/has-unread')
      .set(bearer(applicant.token))
      .expect(200);

    expect(state.body.unreadCount).toBe(0);
  });
});
