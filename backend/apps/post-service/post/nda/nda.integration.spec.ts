// Loaded first so a local DATABASE_URL / REDIS_HOST is visible to the gate.
import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { describe, expect, it, jest } from '@jest/globals';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import Redis from 'ioredis';
import request from 'supertest';
import { App } from 'supertest/types';

import { describeWithDatabaseAndRedis } from '../../../../test/support/integration-gates';
import { notificationsTable } from '../../../../test/support/notifications-table';
import { AuditModule } from '../../../../libs/audit/audit.module';
import { AuthModule } from '../../../identity-service/auth/auth.module';
import { SessionService } from '../../../identity-service/auth/session/session.service';
import { NotificationsModule } from '../../../notification-service/notifications/notifications.module';
import { NotificationStore } from '../../../notification-service/notifications/notification.store';
import { OTP_PROVIDER } from '../../../identity-service/otp/otp.constants';
import type { OtpProvider } from '../../../identity-service/otp/otp-provider.interface';
import { PostsModule } from '../../../feed-service/posts/posts.module';
import { PrismaModule } from '../../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../../libs/database/postgres/prisma.service';
import { REDIS_CLIENT } from '../../../../libs/cache/redis.constants';
import { RedisModule } from '../../../../libs/cache/redis.module';

/**
 * NDA gating end to end over real HTTP (project plan objective #5): a
 * protected post serves its card to everyone and its body and files only to
 * a reader whose signing the owner approved - and takes it away again on
 * revoke. Runs against Postgres and Redis because the agreements table's
 * CHECKs, the session guard and the rate limiter are the things under test.
 */
const describeStack = describeWithDatabaseAndRedis('NDA gating over HTTP (objective #5)');

const noOpOtp: OtpProvider = {
  name: 'noop-otp',
  sendEmail: jest.fn(async () => undefined),
  sendSms: jest.fn(async () => undefined),
};

describeStack('NDA gating over HTTP (objective #5)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let notes: ReturnType<typeof notificationsTable>;
  let redis: Redis;
  let sessions: SessionService;

  const suffix = randomUUID().replace(/-/g, '').slice(0, 12);
  const tag = (prefix: string) => `${prefix}-${suffix}`;

  const userIds: string[] = [];
  const postIds: string[] = [];

  /** The post's owner (the approver) and a reader who wants the files. */
  let owner: { userId: string; token: string };
  let reader: { userId: string; token: string };
  /** A second reader: signs nothing, approves nothing. */
  let stranger: { userId: string; token: string };
  /** The protected post and an ordinary one for the "not gated" answers. */
  let protectedId: string;
  let openId: string;
  /** An Event post that carries an IP value anyway: it must stay fully public. */
  let eventWithIpId: string;

  beforeAll(async () => {
    process.env.JWT_SECRET ||= 'nda-integration-secret';

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        PrismaModule,
        AuditModule,
        NotificationsModule,
        RedisModule,
        AuthModule,
        PostsModule,
      ],
    })
      .overrideProvider(OTP_PROVIDER)
      .useValue(noOpOtp)
      .compile();

    app = moduleRef.createNestApplication();
    // Identical to main.ts, so an unknown field or query parameter is a 400.
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();

    prisma = app.get(PrismaService);
    notes = notificationsTable(app.get(NotificationStore, { strict: false }));
    redis = app.get(REDIS_CLIENT);
    sessions = app.get(SessionService);

    const createUser = async (key: string) => {
      const user = await prisma.user.create({
        data: {
          fullName: `Nda ${key}`,
          firstName: 'Nda',
          email: `${tag(key)}@iihub.test`,
          username: tag(key).toLowerCase().replace(/[^a-z0-9._]/g, '') + '.n',
          consentAt: new Date(),
          accountType: 'individual',
          accountState: 'active',
          emailVerified: true,
        },
        select: { id: true },
      });
      userIds.push(user.id);
      const session = await sessions.createSession(user.id);
      return { userId: user.id, token: session.accessToken };
    };

    owner = await createUser('owner');
    reader = await createUser('reader');
    stranger = await createUser('stranger');

    const protectedPost = await prisma.post.create({
      data: {
        authorId: owner.userId,
        accountType: 'individual',
        accountId: owner.userId,
        postType: 'ug_stem_project',
        status: 'published',
        title: `Protected ${suffix}`,
        body: 'The sensitive technical description.',
        details: {
          accessPolicy: 'NDA_REQUIRED',
          institution: 'IIT Bombay',
          githubRepoUrl: 'https://github.example/secret-repo',
        },
        publishedAt: new Date(Date.now() + 2 * 3600_000),
      },
      select: { id: true },
    });
    protectedId = protectedPost.id;
    postIds.push(protectedId);

    const openPost = await prisma.post.create({
      data: {
        authorId: owner.userId,
        accountType: 'individual',
        accountId: owner.userId,
        postType: 'ug_stem_project',
        status: 'published',
        title: `Open ${suffix}`,
        body: 'An ordinary open-source project.',
        details: { accessPolicy: 'PUBLIC' },
        publishedAt: new Date(Date.now() + 1 * 3600_000),
      },
      select: { id: true },
    });
    openId = openPost.id;
    postIds.push(openId);

    // Event is in Ventures & Innovation but is NOT an NDA category: even a
    // stray accessPolicy NDA_REQUIRED must never gate it.
    const eventPost = await prisma.post.create({
      data: {
        authorId: owner.userId,
        accountType: 'individual',
        accountId: owner.userId,
        postType: 'event',
        status: 'published',
        title: `Demo Day ${suffix}`,
        body: 'A public demo day announcement.',
        details: { accessPolicy: 'NDA_REQUIRED', registerLink: 'https://example.test/register' },
        publishedAt: new Date(Date.now() + 30 * 60_000),
      },
      select: { id: true },
    });
    eventWithIpId = eventPost.id;
    postIds.push(eventWithIpId);
  }, 60000);

  afterAll(async () => {
    // NDA rows cascade with their posts; audit_log is append-only and has no
    // foreign key, so this run's audit rows stay (keyed to unique ids).
    await prisma.post.deleteMany({ where: { id: { in: postIds } } });
    await notes.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await redis.quit();
    await app.close();
  }, 60000);

  const api = () => request(app.getHttpServer());
  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

  /** The pending agreement id, for the owner's approve step. */
  const pendingInboxId = async (): Promise<string> => {
    const { body } = await api()
      .get('/api/nda/requests?status=pending')
      .set(bearer(owner.token))
      .expect(200);
    const mine = body.requests.find(
      (r: { post: { id: string } }) => r.post.id === protectedId,
    );
    expect(mine).toBeDefined();
    return mine.id as string;
  };

  describe('the card is public, the body is not', () => {
    it('serves the detail with the body withheld and no file links', async () => {
      const { body } = await api()
        .get(`/api/feed/${protectedId}`)
        .set(bearer(reader.token))
        .expect(200);

      expect(body.post.gated).toBe(true);
      expect(body.post.ndaState).toBe('none');
      expect(body.post.title).toBe(`Protected ${suffix}`);
      expect(body.post.body).toBeNull();
      expect(body.post.attachments).toEqual([]);
      // Card facts stay; the link straight to the repository does not.
      expect(body.post.details).toEqual({
        accessPolicy: 'NDA_REQUIRED',
        institution: 'IIT Bombay',
      });
    });

    it('keeps an ordinary post untouched and refuses to sign for it', async () => {
      const { body } = await api()
        .get(`/api/feed/${openId}`)
        .set(bearer(reader.token))
        .expect(200);
      expect(body.post.gated).toBe(false);
      expect(body.post.ndaState).toBe('none');
      expect(body.post.body).toBe('An ordinary open-source project.');

      const sign = await api()
        .post(`/api/feed/${openId}/nda`)
        .set(bearer(reader.token))
        .send({ signature: 'Jane Stranger' })
        .expect(409);
      expect(sign.body.message).toContain('not behind an NDA');
    });

    it('never gates an Event post, even when it carries a patent IP value', async () => {
      const { body } = await api()
        .get(`/api/feed/${eventWithIpId}`)
        .set(bearer(reader.token))
        .expect(200);
      expect(body.post.gated).toBe(false);
      expect(body.post.ndaState).toBe('none');
      expect(body.post.body).toBe('A public demo day announcement.');
      expect(body.post.details).toEqual({
        accessPolicy: 'NDA_REQUIRED',
        registerLink: 'https://example.test/register',
      });

      const sign = await api()
        .post(`/api/feed/${eventWithIpId}/nda`)
        .set(bearer(reader.token))
        .send({ signature: 'Jane Reader' })
        .expect(409);
      expect(sign.body.message).toContain('not behind an NDA');
    });

    it('refuses the owner signing their own post, and an anonymous caller', async () => {
      const own = await api()
        .post(`/api/feed/${protectedId}/nda`)
        .set(bearer(owner.token))
        .send({ signature: 'The Owner' })
        .expect(409);
      expect(own.body.message).toContain('already visible to you');

      await api()
        .post(`/api/feed/${protectedId}/nda`)
        .send({ signature: 'Nobody' })
        .expect(401);
    });
  });

  describe('sign -> approve -> revoke', () => {
    it('a signing stays pending until the owner approves', async () => {
      const { body } = await api()
        .post(`/api/feed/${protectedId}/nda`)
        .set(bearer(reader.token))
        .send({ signature: `  Reader ${suffix}  ` })
        .expect(200);
      expect(body.state).toBe('pending');

      const detail = await api()
        .get(`/api/feed/${protectedId}`)
        .set(bearer(reader.token))
        .expect(200);
      expect(detail.body.post.ndaState).toBe('pending');
      expect(detail.body.post.body).toBeNull(); // signed, not yet approved
    });

    it('puts the request in the owner inbox with the signer and the post', async () => {
      const { body } = await api()
        .get('/api/nda/requests?status=pending')
        .set(bearer(owner.token))
        .expect(200);

      const mine = body.requests.find((r: { post: { id: string } }) => r.post.id === protectedId);
      expect(mine).toMatchObject({
        status: 'pending',
        signature: `Reader ${suffix}`, // trimmed on the way in
        post: { id: protectedId, title: `Protected ${suffix}` },
        signer: { id: reader.userId, displayName: `Nda reader` },
      });
      // The stranger manages nothing: their inbox is empty, not this one's.
      const theirs = await api()
        .get('/api/nda/requests?status=pending')
        .set(bearer(stranger.token))
        .expect(200);
      expect(theirs.body.requests).toEqual([]);
    });

    it('notifies the owner that someone signed', async () => {
      await expect(
        notes.count({ where: { userId: owner.userId, type: 'nda_request' } }),
      ).resolves.toBeGreaterThanOrEqual(1);
    });

    it('nobody but the owner may decide', async () => {
      const agreementId = await pendingInboxId();
      // Another account's id answers404 - the same as a made-up one, so
      // agreement ids cannot be probed.
      await api()
        .post(`/api/nda/requests/${agreementId}/approve`)
        .set(bearer(stranger.token))
        .expect(404);
      await api()
        .post(`/api/nda/requests/${randomUUID()}/approve`)
        .set(bearer(owner.token))
        .expect(404);
    });

    it('approving unlocks the body on the very next read', async () => {
      const agreementId = await pendingInboxId();
      const { body } = await api()
        .post(`/api/nda/requests/${agreementId}/approve`)
        .set(bearer(owner.token))
        .expect(200);
      expect(body.state).toBe('approved');

      const detail = await api()
        .get(`/api/feed/${protectedId}`)
        .set(bearer(reader.token))
        .expect(200);
      expect(detail.body.post.ndaState).toBe('approved');
      expect(detail.body.post.body).toBe('The sensitive technical description.');
      expect(detail.body.post.details).toEqual({
        accessPolicy: 'NDA_REQUIRED',
        institution: 'IIT Bombay',
        githubRepoUrl: 'https://github.example/secret-repo',
      });

      // The stranger still sees nothing: approval is per reader.
      const other = await api()
        .get(`/api/feed/${protectedId}`)
        .set(bearer(stranger.token))
        .expect(200);
      expect(other.body.post.body).toBeNull();
    });

    it('notifies the reader of the decision', async () => {
      await expect(
        notes.count({ where: { userId: reader.userId, type: 'nda_decided' } }),
      ).resolves.toBeGreaterThanOrEqual(1);
    });

    it('revoking takes the body away again on the next read', async () => {
      // The inbox defaults to pending; ask for the approved row explicitly.
      const { body } = await api()
        .get('/api/nda/requests?status=approved')
        .set(bearer(owner.token))
        .expect(200);
      const approved = body.requests.find(
        (r: { post: { id: string } }) => r.post.id === protectedId,
      );
      expect(approved).toBeDefined();

      const { body: decided } = await api()
        .post(`/api/nda/requests/${approved.id}/revoke`)
        .set(bearer(owner.token))
        .expect(200);
      expect(decided.state).toBe('revoked');

      const detail = await api()
        .get(`/api/feed/${protectedId}`)
        .set(bearer(reader.token))
        .expect(200);
      expect(detail.body.post.ndaState).toBe('revoked');
      expect(detail.body.post.body).toBeNull();
    });

    it('a revoked reader may sign again: back to pending, one row per reader', async () => {
      const { body } = await api()
        .post(`/api/feed/${protectedId}/nda`)
        .set(bearer(reader.token))
        .send({ signature: `Reader ${suffix}` })
        .expect(200);
      expect(body.state).toBe('pending');

      const rows = await prisma.ndaAgreement.findMany({
        where: { postId: protectedId, signerId: reader.userId },
        select: { id: true, status: true },
      });
      expect(rows).toHaveLength(1); // re-signing updates, never duplicates
      expect(rows[0]!.status).toBe('pending');
    });

    it('an empty signature line is refused', async () => {
      const { body } = await api()
        .post(`/api/feed/${protectedId}/nda`)
        .set(bearer(stranger.token))
        .send({ signature: '   ' })
        .expect(400);
      expect(body.message).toContain('full name');
    });
  });

  describe('the audit trail', () => {
    it('records the signing, the approval and the revocation', async () => {
      const actions = await prisma.auditLog.findMany({
        where: {
          entityId: { in: (await prisma.ndaAgreement.findMany({
            where: { postId: protectedId },
            select: { id: true },
          })).map((r) => r.id) },
          action: { in: ['nda_sign', 'nda_approve', 'nda_revoke'] },
        },
        select: { action: true, actorId: true },
      });
      expect(actions.map((a) => a.action).sort()).toEqual([
        'nda_approve',
        'nda_revoke',
        'nda_sign',
        'nda_sign', // the initial signing, and the re-sign after the revoke
      ]);
      expect(actions.find((a) => a.action === 'nda_sign')!.actorId).toBe(reader.userId);
      expect(actions.find((a) => a.action === 'nda_approve')!.actorId).toBe(owner.userId);
      expect(actions.find((a) => a.action === 'nda_revoke')!.actorId).toBe(owner.userId);
    });
  });
});
