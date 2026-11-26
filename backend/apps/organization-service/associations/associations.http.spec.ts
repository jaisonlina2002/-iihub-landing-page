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
import { AssociationRetentionService } from './association-retention.service';
import { AssociationsModule } from './associations.module';

const describeStack = describeWithDatabaseAndRedis('Institution associations');

/**
 * Consented person <-> institution associations over HTTP with real rows:
 * either side starts, the other agrees; adults only; one open row per pair;
 * every change audited and counted; each side reaches only its own rows.
 */
describeStack('Institution associations (HTTP)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let sessions: SessionService;
  const suffix = randomUUID().replace(/-/g, '').slice(0, 10);
  let counter = 0;

  beforeAll(async () => {
    process.env.JWT_SECRET ||= 'associations-integration-secret';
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

  const ADULT_DOB = new Date(Date.UTC(new Date().getUTCFullYear() - 25, 2, 10));
  const MINOR_DOB = new Date(Date.UTC(new Date().getUTCFullYear() - 16, 2, 10));

  const makeUser = async (accountType = 'individual', opts: { dob?: Date | null; visibility?: string } = {}) => {
    const tag = `${++counter}`;
    const user = await prisma.user.create({
      data: {
        fullName: `Student ${tag}`,
        firstName: 'Student',
        username: `asc${tag}${suffix}`,
        email: `asc-${tag}-${suffix}@iihub.test`,
        consentAt: new Date(),
        accountType,
        accountState: 'active',
        emailVerified: true,
        visibility: opts.visibility ?? 'public',
        dateOfBirth: opts.dob === undefined ? ADULT_DOB : opts.dob,
      },
    });
    return user.id;
  };

  const makeInstitution = async () => {
    const slug = `asc-col-${++counter}-${suffix}`;
    const inst = await prisma.institution.create({
      data: {
        name: `Kaveri College ${counter} ${suffix}`,
        type: 'college',
        status: 'approved',
        verified: true,
        domain: `${slug}.test`,
        slug,
      },
    });
    const admin = await makeUser('institution', { dob: null });
    await prisma.institutionMember.create({
      data: { institutionId: inst.institutionId, userId: admin, role: 'admin', status: 'active' },
    });
    return { id: inst.institutionId, slug, admin, adminToken: await token(admin) };
  };

  /** The person names the institution in their education (a People link). */
  const listsInEducation = async (institutionId: string, userId: string, current = true) => {
    await prisma.orgAffiliation.create({
      data: {
        accountType: 'institution',
        accountId: institutionId,
        userId,
        relation: 'student',
        title: 'B.Tech',
        current,
        isPublic: true,
        listableFrom: new Date(Date.UTC(ADULT_DOB.getUTCFullYear() + 18, 2, 10)),
      },
    });
  };

  const token = async (userId: string) => (await sessions.createSession(userId)).accessToken;
  const as = (t: string) => ({ authorization: `Bearer ${t}` });
  const api = () => request(app.getHttpServer());

  const requestJoin = (t: string, slug: string, relationshipType = 'current_student') =>
    api().post('/api/associations').set(as(t)).send({ institution: slug, relationshipType });
  const directory = (t: string, query = '') => api().get(`/api/institution/associations${query}`).set(as(t));
  const stats = (institutionId: string) =>
    prisma.accountStats.findUnique({
      where: { accountType_accountId: { accountType: 'institution', accountId: institutionId } },
      select: { associationsActive: true, associationsPending: true },
    });
  const auditActions = async (id: string) =>
    (
      await prisma.auditLog.findMany({
        where: { entityType: 'institution_association', entityId: id },
        orderBy: { timestamp: 'asc' },
        select: { action: true },
      })
    ).map((row) => row.action);

  describe('a person asks, the institution answers', () => {
    it('request -> pending -> approved, counted and audited', async () => {
      const inst = await makeInstitution();
      const me = await makeUser();
      const t = await token(me);

      const created = await requestJoin(t, inst.slug).expect(201);
      const id = created.body.association.id;
      expect(created.body.association).toMatchObject({ status: 'pending', initiatedBy: 'student', relationshipType: 'current_student' });
      expect(await stats(inst.id)).toEqual({ associationsActive: 0, associationsPending: 1 });

      const pending = await directory(inst.adminToken, '?status=pending').expect(200);
      expect(pending.body.associations.map((a: { id: string }) => a.id)).toEqual([id]);
      expect(pending.body.associations[0].person).toEqual(
        expect.objectContaining({ userId: me, fullName: expect.any(String) }),
      );
      expect(pending.body.counts).toEqual({ active: 0, pending: 1 });

      const approved = await api().post(`/api/institution/associations/${id}/approve`).set(as(inst.adminToken)).expect(200);
      expect(approved.body.association.status).toBe('active');
      expect(await stats(inst.id)).toEqual({ associationsActive: 1, associationsPending: 0 });

      // Approving twice is not an error, and is not audited twice.
      await api().post(`/api/institution/associations/${id}/approve`).set(as(inst.adminToken)).expect(200);
      expect(await auditActions(id)).toEqual(['association_request', 'association_approve']);

      // The page button sees it.
      const status = await api().get(`/api/associations/institution/${inst.slug}`).set(as(t)).expect(200);
      expect(status.body).toMatchObject({ eligible: true, association: { id, status: 'active' } });
    });

    it('refuses a second open request to the same institution', async () => {
      const inst = await makeInstitution();
      const t = await token(await makeUser());
      await requestJoin(t, inst.slug).expect(201);
      await requestJoin(t, inst.slug, 'alumni').expect(409);
    });

    it('a rejected person may ask again later; the old row stays as history', async () => {
      const inst = await makeInstitution();
      const me = await makeUser();
      const t = await token(me);
      const first = (await requestJoin(t, inst.slug).expect(201)).body.association.id;
      const rejected = await api().post(`/api/institution/associations/${first}/reject`).set(as(inst.adminToken)).expect(200);
      expect(rejected.body.association).toMatchObject({ status: 'rejected', endedBy: 'institution' });
      // Approving a rejected request is no longer possible.
      await api().post(`/api/institution/associations/${first}/approve`).set(as(inst.adminToken)).expect(409);

      await requestJoin(t, inst.slug).expect(201);
      const mine = await api().get('/api/associations').set(as(t)).expect(200);
      expect(mine.body.associations.map((a: { status: string }) => a.status)).toEqual(['pending', 'rejected']);
      expect(mine.body.associations[0].institution).toMatchObject({ id: inst.id, slug: inst.slug });
    });

    it('a person can cancel their own pending request', async () => {
      const inst = await makeInstitution();
      const t = await token(await makeUser());
      const id = (await requestJoin(t, inst.slug).expect(201)).body.association.id;
      const res = await api().post(`/api/associations/${id}/withdraw`).set(as(t)).expect(200);
      expect(res.body.association).toMatchObject({ status: 'withdrawn', endedBy: 'student' });
      expect(await auditActions(id)).toEqual(['association_request', 'association_cancel']);
      expect(await stats(inst.id)).toEqual({ associationsActive: 0, associationsPending: 0 });
    });
  });

  describe('adults only', () => {
    it('refuses a person under 18 or of unknown age', async () => {
      const inst = await makeInstitution();
      const minor = await token(await makeUser('individual', { dob: MINOR_DOB }));
      const unknown = await token(await makeUser('individual', { dob: null }));
      await requestJoin(minor, inst.slug).expect(403);
      await requestJoin(unknown, inst.slug).expect(403);

      const status = await api().get(`/api/associations/institution/${inst.slug}`).set(as(minor)).expect(200);
      expect(status.body).toMatchObject({ eligible: false, association: null });
    });
  });

  describe('the institution invites, the person answers', () => {
    it('invites only people who list it in their education', async () => {
      const inst = await makeInstitution();
      const stranger = await makeUser();
      await api()
        .post('/api/institution/associations/invite')
        .set(as(inst.adminToken))
        .send({ userId: stranger, relationshipType: 'alumni' })
        .expect(404);
    });

    it('candidate -> invite -> accepted; the candidate list drops them', async () => {
      const inst = await makeInstitution();
      const me = await makeUser();
      await listsInEducation(inst.id, me, false);

      const candidates = await api().get('/api/institution/associations/candidates').set(as(inst.adminToken)).expect(200);
      expect(candidates.body.people).toEqual([expect.objectContaining({ userId: me, suggestedType: 'alumni' })]);

      const invited = await api()
        .post('/api/institution/associations/invite')
        .set(as(inst.adminToken))
        .send({ userId: me, relationshipType: 'alumni' })
        .expect(201);
      const id = invited.body.association.id;
      expect(invited.body.association).toMatchObject({ status: 'pending', initiatedBy: 'institution' });

      const after = await api().get('/api/institution/associations/candidates').set(as(inst.adminToken)).expect(200);
      expect(after.body.people).toEqual([]);

      // The person cannot "withdraw" an invite (they decline it) and the institution cannot approve its own.
      const t = await token(me);
      await api().post(`/api/associations/${id}/withdraw`).set(as(t)).expect(409);
      await api().post(`/api/institution/associations/${id}/approve`).set(as(inst.adminToken)).expect(409);

      const accepted = await api().post(`/api/associations/${id}/accept`).set(as(t)).expect(200);
      expect(accepted.body.association.status).toBe('active');
      expect(await auditActions(id)).toEqual(['association_invite', 'association_accept']);
    });

    it('a person can decline; the institution can cancel its own invite', async () => {
      const inst = await makeInstitution();
      const a = await makeUser();
      const b = await makeUser();
      await listsInEducation(inst.id, a);
      await listsInEducation(inst.id, b);
      const invite = async (userId: string) =>
        (
          await api()
            .post('/api/institution/associations/invite')
            .set(as(inst.adminToken))
            .send({ userId, relationshipType: 'current_student' })
            .expect(201)
        ).body.association.id;

      const ida = await invite(a);
      const declined = await api().post(`/api/associations/${ida}/decline`).set(as(await token(a))).expect(200);
      expect(declined.body.association).toMatchObject({ status: 'rejected', endedBy: 'student' });

      const idb = await invite(b);
      const cancelled = await api().post(`/api/institution/associations/${idb}/remove`).set(as(inst.adminToken)).expect(200);
      expect(cancelled.body.association).toMatchObject({ status: 'withdrawn', endedBy: 'institution' });
      expect(await auditActions(idb)).toEqual(['association_invite', 'association_cancel']);
    });
  });

  describe('ending and changing an active association', () => {
    const activate = async () => {
      const inst = await makeInstitution();
      const me = await makeUser();
      const t = await token(me);
      const id = (await requestJoin(t, inst.slug).expect(201)).body.association.id;
      await api().post(`/api/institution/associations/${id}/approve`).set(as(inst.adminToken)).expect(200);
      return { inst, me, t, id };
    };

    it('the person withdraws', async () => {
      const { inst, t, id } = await activate();
      const res = await api().post(`/api/associations/${id}/withdraw`).set(as(t)).expect(200);
      expect(res.body.association).toMatchObject({ status: 'withdrawn', endedBy: 'student' });
      expect(await stats(inst.id)).toEqual({ associationsActive: 0, associationsPending: 0 });
      expect(await auditActions(id)).toContain('association_withdraw');
    });

    it('the institution removes', async () => {
      const { inst, id } = await activate();
      const res = await api().post(`/api/institution/associations/${id}/remove`).set(as(inst.adminToken)).expect(200);
      expect(res.body.association).toMatchObject({ status: 'withdrawn', endedBy: 'institution' });
      expect(await auditActions(id)).toContain('association_remove');
      // A closed association cannot be changed.
      await api()
        .patch(`/api/institution/associations/${id}`)
        .set(as(inst.adminToken))
        .send({ relationshipType: 'alumni' })
        .expect(409);
    });

    it('the institution changes the type; the directory filters by it', async () => {
      const { inst, id } = await activate();
      const res = await api()
        .patch(`/api/institution/associations/${id}`)
        .set(as(inst.adminToken))
        .send({ relationshipType: 'alumni' })
        .expect(200);
      expect(res.body.association.relationshipType).toBe('alumni');
      await api()
        .patch(`/api/institution/associations/${id}`)
        .set(as(inst.adminToken))
        .send({ relationshipType: 'alumni' })
        .expect(409);
      await api()
        .patch(`/api/institution/associations/${id}`)
        .set(as(inst.adminToken))
        .send({ relationshipType: 'principal' })
        .expect(400);

      const alumni = await directory(inst.adminToken, '?type=alumni').expect(200);
      expect(alumni.body.associations.map((a: { id: string }) => a.id)).toEqual([id]);
      const students = await directory(inst.adminToken, '?type=current_student').expect(200);
      expect(students.body.associations).toEqual([]);
    });
  });

  describe('privacy and access', () => {
    it('shows a consenting private-profile person to the institution by name only', async () => {
      const inst = await makeInstitution();
      const me = await makeUser('individual', { visibility: 'private' });
      const id = (await requestJoin(await token(me), inst.slug).expect(201)).body.association.id;
      const res = await directory(inst.adminToken, '?status=pending').expect(200);
      const [row] = res.body.associations;
      expect(row.id).toBe(id);
      // The verified tick is a display mark beside the name, like the photo.
      expect(Object.keys(row.person).sort()).toEqual(['avatarUrl', 'fullName', 'userId', 'username', 'verified']);
    });

    it('keeps each side to its own rows', async () => {
      const mine = await makeInstitution();
      const other = await makeInstitution();
      const me = await makeUser();
      const t = await token(me);
      const id = (await requestJoin(t, mine.slug).expect(201)).body.association.id;

      // Another institution cannot see or answer it.
      await api().post(`/api/institution/associations/${id}/approve`).set(as(other.adminToken)).expect(404);
      expect((await directory(other.adminToken, '?status=pending').expect(200)).body.associations).toEqual([]);
      // Another person cannot touch it.
      const stranger = await token(await makeUser());
      await api().post(`/api/associations/${id}/withdraw`).set(as(stranger)).expect(404);
    });

    it('closes each side to the wrong kind of account', async () => {
      const inst = await makeInstitution();
      const person = await token(await makeUser());
      const orgAdmin = await token(await makeUser('organization'));
      await directory(person).expect(403);
      await directory(orgAdmin).expect(403);
      await api().get('/api/associations').set(as(inst.adminToken)).expect(403);
      await api().get('/api/associations').expect(401);
    });

    it('pages with a cursor and caps the limit', async () => {
      const inst = await makeInstitution();
      for (let i = 0; i < 3; i += 1) await requestJoin(await token(await makeUser()), inst.slug).expect(201);
      const first = await directory(inst.adminToken, '?status=pending&limit=2').expect(200);
      expect(first.body.associations).toHaveLength(2);
      expect(first.body.nextCursor).toEqual(expect.any(String));
      const second = await directory(inst.adminToken, `?status=pending&limit=2&cursor=${first.body.nextCursor}`).expect(200);
      expect(second.body.associations).toHaveLength(1);
      expect(second.body.nextCursor).toBeNull();
      await directory(inst.adminToken, '?limit=51').expect(400);
      await directory(inst.adminToken, '?cursor=bogus').expect(400);
    });
  });

  describe('retention', () => {
    it('deletes closed rows a year after they closed, never open ones', async () => {
      const inst = await makeInstitution();
      const old = await makeUser();
      const open = await makeUser();
      const longAgo = new Date(Date.now() - 400 * 24 * 60 * 60 * 1000);
      const closed = await prisma.institutionAssociation.create({
        data: {
          institutionId: inst.id,
          userId: old,
          relationshipType: 'alumni',
          status: 'withdrawn',
          initiatedBy: 'student',
          endedBy: 'student',
          endedAt: longAgo,
        },
      });
      const active = await prisma.institutionAssociation.create({
        data: { institutionId: inst.id, userId: open, relationshipType: 'alumni', status: 'active', initiatedBy: 'student' },
      });

      await app.get(AssociationRetentionService).sweep();
      expect(await prisma.institutionAssociation.findUnique({ where: { id: closed.id } })).toBeNull();
      expect(await prisma.institutionAssociation.findUnique({ where: { id: active.id } })).not.toBeNull();
    });
  });
});
