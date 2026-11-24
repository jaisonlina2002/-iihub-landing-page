// Loaded first so a local DATABASE_URL / REDIS_HOST is visible to the gate.
import 'dotenv/config';

import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';

import { describeWithDatabaseAndRedis } from '../../../test/support/integration-gates';
import { AuditModule } from '../../../libs/audit/audit.module';
import { AuthModule } from '../../identity-service/auth/auth.module';
import { SessionService } from '../../identity-service/auth/session/session.service';
import { NotificationsService } from '../../notification-service/notifications/notifications.service';
import { PostModule } from '../../post-service/post/post.module';
import { PrismaModule } from '../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { RedisModule } from '../../../libs/cache/redis.module';
import { InstitutionPostFanoutService } from './institution-post-fanout.service';

const describeStack = describeWithDatabaseAndRedis('Institution announcements');

type Note = { userId: string; type: string; title: string; body?: string; entityId?: string; eventId: string; data?: unknown };

/**
 * Institution Workspace step 4 over HTTP with real rows: the announcement type
 * is for institutions only; "Notify my students" queues a durable job in the
 * publish transaction, and the job tells confirmed associations only (all, or
 * the chosen types), once each. The notification store is replaced by a
 * recorder; everything else is real.
 */
describeStack('Institution announcements (HTTP)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let sessions: SessionService;
  let fanout: InstitutionPostFanoutService;
  let storageRoot = '';
  const sent: Note[] = [];
  const suffix = randomUUID().replace(/-/g, '').slice(0, 10);
  let counter = 0;

  beforeAll(async () => {
    process.env.JWT_SECRET ||= 'announcements-spec-secret';
    storageRoot = await mkdtemp(path.join(tmpdir(), 'iihub-announce-'));
    process.env.POST_ATTACHMENTS_DIR = storageRoot;
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        PrismaModule,
        AuditModule,
        RedisModule,
        AuthModule,
        PostModule,
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    prisma = app.get(PrismaService);
    sessions = app.get(SessionService);
    fanout = app.get(InstitutionPostFanoutService);

    const notifications = app.get(NotificationsService);
    // Record what would be written; the same event id twice counts once, as the store's unique index does.
    jest.spyOn(notifications, 'writeMany').mockImplementation((async (inputs: Note[]) => {
      let fresh = 0;
      for (const input of inputs) {
        if (sent.some((n) => n.eventId === input.eventId && n.userId === input.userId)) continue;
        sent.push(input);
        fresh += 1;
      }
      return fresh;
    }) as never);
    // The publisher's own "your post is live" note is not under test here.
    jest.spyOn(notifications, 'write').mockResolvedValue(null as never);
  }, 60_000);

  afterAll(async () => {
    await app.close();
    await rm(storageRoot, { recursive: true, force: true });
    delete process.env.POST_ATTACHMENTS_DIR;
  });

  beforeEach(() => {
    sent.length = 0;
  });

  const makeUser = async (accountType = 'individual') => {
    const tag = `${++counter}`;
    return (
      await prisma.user.create({
        data: {
          fullName: `Ann ${tag}`,
          firstName: 'Ann',
          username: `ann${tag}${suffix}`,
          email: `ann-${tag}-${suffix}@iihub.test`,
          consentAt: new Date(),
          accountType,
          accountState: 'active',
          emailVerified: true,
          dateOfBirth: new Date(Date.UTC(1998, 1, 1)),
        },
      })
    ).id;
  };

  const makeInstitution = async () => {
    const slug = `ann-col-${++counter}-${suffix}`;
    const inst = await prisma.institution.create({
      data: { name: `Kaveri ${counter} ${suffix}`, type: 'college', status: 'approved', verified: true, domain: `${slug}.test`, slug },
    });
    const admin = await makeUser('institution');
    await prisma.institutionMember.create({
      data: { institutionId: inst.institutionId, userId: admin, role: 'admin', status: 'active' },
    });
    await prisma.creditLedger.create({
      data: { accountType: 'institution', accountId: inst.institutionId, amount: 10, reason: 'dev_seed' },
    });
    return { id: inst.institutionId, admin, token: await token(admin) };
  };

  const associate = async (institutionId: string, relationshipType: string, status = 'active') => {
    const userId = await makeUser();
    const closed = status === 'rejected' || status === 'withdrawn';
    await prisma.institutionAssociation.create({
      data: {
        institutionId,
        userId,
        relationshipType,
        status,
        initiatedBy: 'student',
        ...(closed ? { endedBy: 'student', endedAt: new Date() } : {}),
      },
    });
    return userId;
  };

  const token = async (userId: string) => (await sessions.createSession(userId)).accessToken;
  const as = (t: string) => ({ authorization: `Bearer ${t}` });
  const api = () => request(app.getHttpServer());

  const draft = (t: string, postType = 'announcement') =>
    api().post('/api/posts/drafts').set(as(t)).send({ postType, title: 'Semester results are out', body: 'Check the portal.' });
  const publish = (t: string, postId: string, body?: unknown) => {
    const req = api().post(`/api/posts/${postId}/publish`).set(as(t));
    return body === undefined ? req : req.send(body as object);
  };

  /** Waits for the fast path to finish the job, then makes sure nothing is left. */
  const settle = async (postId: string) => {
    for (let i = 0; i < 100; i += 1) {
      const job = await prisma.institutionFanoutJob.findUnique({ where: { postId } });
      if (!job || job.status !== 'pending') return job;
      await new Promise((r) => setTimeout(r, 50));
    }
    await fanout.runToEnd(postId);
    return prisma.institutionFanoutJob.findUnique({ where: { postId } });
  };

  describe('the announcement type', () => {
    it('is for institutions only', async () => {
      const inst = await makeInstitution();
      await draft(inst.token).expect(201);

      const person = await token(await makeUser());
      await draft(person).expect(403);
      // Nor can a post become one later.
      const job = (await draft(person, 'job_opening').expect(201)).body.post;
      await api()
        .patch(`/api/posts/${job.id}`)
        .set(as(person))
        .send({ expectedVersion: job.version, postType: 'announcement' })
        .expect(403);
    });
  });

  describe('Notify my students', () => {
    it('tells every confirmed association once, and no one else', async () => {
      const inst = await makeInstitution();
      const a = await associate(inst.id, 'current_student');
      const b = await associate(inst.id, 'alumni');
      const pending = await associate(inst.id, 'current_student', 'pending');
      const left = await associate(inst.id, 'alumni', 'withdrawn');
      const other = await makeInstitution();
      const elsewhere = await associate(other.id, 'current_student');

      const post = (await draft(inst.token).expect(201)).body.post;
      const res = await publish(inst.token, post.id, { notifyStudents: {} }).expect(200);
      expect(res.body).toMatchObject({ charged: true, notifyingStudents: true });

      const job = await settle(post.id);
      expect(job).toMatchObject({ status: 'done', written: 2 });
      expect(sent.map((n) => n.userId).sort()).toEqual([a, b].sort());
      expect(sent.map((n) => n.userId)).not.toEqual(expect.arrayContaining([pending, left, elsewhere]));
      expect(sent[0]).toMatchObject({
        type: 'college_announcement',
        title: expect.stringContaining('posted an announcement'),
        body: 'Semester results are out',
        entityId: post.id,
        data: { audience: [] },
      });

      // A repeat publish spends nothing and notifies no one again.
      const again = await publish(inst.token, post.id, { notifyStudents: {} }).expect(200);
      expect(again.body).toMatchObject({ charged: false });
      await fanout.runToEnd(post.id);
      expect(sent).toHaveLength(2);
    });

    it('can target chosen relationship types, on any institution post', async () => {
      const inst = await makeInstitution();
      const student = await associate(inst.id, 'current_student');
      const scholar = await associate(inst.id, 'research_scholar');
      await associate(inst.id, 'alumni');
      await associate(inst.id, 'faculty');

      const post = (await draft(inst.token, 'internship_opening').expect(201)).body.post;
      await publish(inst.token, post.id, { notifyStudents: { types: ['current_student', 'research_scholar'] } }).expect(200);
      await settle(post.id);

      expect(sent.map((n) => n.userId).sort()).toEqual([student, scholar].sort());
      expect(sent[0].title).toContain('shared a new post');
      expect(sent[0].data).toEqual({ audience: ['current_student', 'research_scholar'] });
    });

    it('notifies no one unless asked', async () => {
      const inst = await makeInstitution();
      await associate(inst.id, 'current_student');
      const post = (await draft(inst.token).expect(201)).body.post;
      const res = await publish(inst.token, post.id).expect(200);
      expect(res.body.notifyingStudents).toBe(false);
      expect(await prisma.institutionFanoutJob.findUnique({ where: { postId: post.id } })).toBeNull();
    });

    it('is refused for anyone but an institution, and checks the types', async () => {
      const personId = await makeUser();
      const person = await token(personId);
      await prisma.creditLedger.create({
        data: { accountType: 'individual', accountId: personId, amount: 5, reason: 'dev_seed' },
      });
      const post = (await draft(person, 'job_opening').expect(201)).body.post;
      await publish(person, post.id, { notifyStudents: {} }).expect(400);

      const inst = await makeInstitution();
      const own = (await draft(inst.token).expect(201)).body.post;
      await publish(inst.token, own.id, { notifyStudents: { types: ['principal'] } }).expect(400);
      await publish(inst.token, own.id, { creditCost: 0 }).expect(400);
    });

    it('tells no one about a post deleted before the job ran', async () => {
      const inst = await makeInstitution();
      await associate(inst.id, 'current_student');
      const post = (await draft(inst.token).expect(201)).body.post;
      // Enqueue by hand, as a publish would, then delete the post before the worker runs.
      await prisma.post.update({ where: { id: post.id }, data: { status: 'published', publishedAt: new Date(), deletedAt: new Date() } });
      await prisma.institutionFanoutJob.create({ data: { postId: post.id, institutionId: inst.id, authorId: inst.admin, types: [] } });

      await fanout.runToEnd(post.id);
      expect(sent).toEqual([]);
      expect((await prisma.institutionFanoutJob.findUnique({ where: { postId: post.id } }))?.status).toBe('done');
    });
  });
});
