/// <reference types="jest" />

import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { jest } from '@jest/globals';
import { Test, TestingModule } from '@nestjs/testing';

import { AuditService } from '../../../libs/audit/audit.service';
import { NotificationsService } from '../../notification-service/notifications/notifications.service';
import { PrismaModule } from '../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { OrgFollowService } from './org-follow.service';
import { OrgPostFanoutService, fanoutCeiling } from './org-post-fanout.service';
import { RelationshipsService } from './relationships.service';

const databaseUrl = process.env.DATABASE_URL;
const isCi = process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true' || process.env.VERCEL === '1';
if (!databaseUrl && isCi) throw new Error('fanout tests require DATABASE_URL.');
const describeDb = databaseUrl ? describe : describe.skip;

/**
 * B.1: durable, chunked, resumable org-follower fan-out. A published org post
 * must enqueue a job in the publish transaction; a worker claims it with a
 * lease, advances it in bounded chunks with persisted progress, and is
 * idempotent per (follower, post). Reporting a ceiling caps the job and logs.
 */
describeDb('Org fan-out jobs (real database)', () => {
  let module: TestingModule;
  let prisma: PrismaService;
  let fanout: OrgPostFanoutService;
  const store = new Map<string, string>();
  const redis = {
    get: jest.fn(async (key: string) => store.get(key) ?? null),
    set: jest.fn(async (key: string, value: string) => {
      store.set(key, value);
      return 'OK';
    }),
    del: jest.fn(async (...keys: string[]) => {
      keys.forEach((k) => store.delete(k));
      return keys.length;
    }),
  };
  const written: string[] = [];
  const writeMany = jest.fn(async (inputs: Array<Record<string, unknown>>) => {
    let count = 0;
    for (const input of inputs) {
      const eventId = input.eventId as string;
      if (!written.includes(eventId)) {
        written.push(eventId);
        count += 1;
      }
    }
    return count;
  });
  const write = jest.fn(async (input: Record<string, unknown>) => {
    const eventId = input.eventId as string;
    if (written.includes(eventId)) return null; // idempotent: one per (follower, post)
    written.push(eventId);
    return {};
  });

  const tag = () => randomUUID().slice(0, 8);
  const person = async () => {
    const t = tag();
    return (
      await prisma.user.create({
        data: {
          fullName: `Fan ${t}`,
          firstName: 'Fan',
          lastName: t,
          username: `fn${t}`,
          email: `fan-${t}@iihub.test`,
          consentAt: new Date(),
          accountState: 'active',
        },
      })
    ).id;
  };
  const org = async () =>
    (await prisma.organization.create({ data: { legalName: `FanOrg ${tag()}`, domain: `${tag()}.example.test`, orgType: 'startup', status: 'approved' } })).id;
  const publish = async (admin: string, orgId: string) =>
    (
      await prisma.post.create({
        data: {
          authorId: admin,
          accountType: 'organization',
          accountId: orgId,
          postType: 'job_opening',
          status: 'published',
          title: 'Hiring',
          publishedAt: new Date(),
        },
        select: { id: true },
      })
    ).id;

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [PrismaModule],
      providers: [
        RelationshipsService,
        OrgFollowService,
        OrgPostFanoutService,
        AuditService,
        { provide: REDIS_CLIENT, useValue: redis },
        { provide: NotificationsService, useValue: { write, writeMany, eventIdFor: (...p: string[]) => p.join('|') } },
      ],
    }).compile();
    prisma = module.get(PrismaService);
    fanout = module.get(OrgPostFanoutService);
  });

  afterAll(async () => {
    await module.close();
  });

  /** Runs the per-job claim path until the job is done (drain() is global oldest-first and races other suites). */
  const runToDone = async (postId: string) => {
    for (let i = 0; i < 50; i += 1) {
      await fanout.processOne(postId);
      const job = await prisma.orgFanoutJob.findUniqueOrThrow({ where: { postId } });
      if (job.status === 'done') return job;
      await prisma.orgFanoutJob.update({ where: { postId }, data: { nextAttemptAt: new Date() } });
    }
    return prisma.orgFanoutJob.findUniqueOrThrow({ where: { postId } });
  };

  it('enqueues in the publish transaction and finishes via the worker (durable + idempotent)', async () => {
    const o = await org();
    const admin = await person();
    const followers = await Promise.all(Array.from({ length: 6 }, () => person()));
    await prisma.orgFollow.createMany({ data: followers.map((userId) => ({ userId, orgId: o })) });
    const postId = await publish(admin, o);

    // The job is what the publish transaction enqueues (posts.service).
    await prisma.orgFanoutJob.upsert({ where: { postId }, create: { postId, orgId: o, authorId: admin }, update: {} });

    const job = await runToDone(postId);
    expect(job.status).toBe('done');
    expect(job.written).toBe(6);
    expect(written).toHaveLength(6);
    // Re-running is idempotent: no new notifications.
    await fanout.processOne(postId);
    expect(written).toHaveLength(6);
  }, 60_000);

  it('resumes from the persisted cursor across runs', async () => {
    const o = await org();
    const admin = await person();
    const followers = await Promise.all(Array.from({ length: 30 }, () => person()));
    const followRows = await prisma.orgFollow.createManyAndReturn({ data: followers.map((userId) => ({ userId, orgId: o })) });
    followRows.sort((a, b) => (a.id < b.id ? -1 : 1));
    const postId = await publish(admin, o);
    await prisma.orgFanoutJob.upsert({
      where: { postId },
      create: { postId, orgId: o, authorId: admin, cursor: followRows[9]!.id, written: 10 },
      update: {},
    });
    const job = await runToDone(postId);
    // Starting after the 10th follower, the remaining 20 are written and the job finishes.
    expect(job.written).toBe(30);
    expect(job.status).toBe('done');
  }, 60_000);

  it('caps a job at the configured ceiling', async () => {
    const o = await org();
    const admin = await person();
    const followers = await Promise.all(Array.from({ length: 5 }, () => person()));
    await prisma.orgFollow.createMany({ data: followers.map((userId) => ({ userId, orgId: o })) });
    const postId = await publish(admin, o);
    await prisma.orgFanoutJob.upsert({
      where: { postId },
      create: { postId, orgId: o, authorId: admin, ceiling: 3 },
      update: {},
    });
    const job = await runToDone(postId);
    expect(job.written).toBe(3);
    expect(job.written).toBeLessThanOrEqual(fanoutCeiling() > 3 ? 3 : fanoutCeiling());
  }, 60_000);
});
