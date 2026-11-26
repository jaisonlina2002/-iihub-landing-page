// Loaded first so a local DATABASE_URL / REDIS_HOST is visible to the gate.
import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import Redis from 'ioredis';
import request from 'supertest';
import { App } from 'supertest/types';

import { describeWithDatabaseAndRedis } from '../../../test/support/integration-gates';
import { AuditModule } from '../../../libs/audit/audit.module';
import { NotificationsModule } from '../../notification-service/notifications/notifications.module';
import { AuthModule } from '../../identity-service/auth/auth.module';
import { PlatformAdminAuthService } from '../../identity-service/auth/rbac/platform-admin-auth.service';
import { SessionService } from '../../identity-service/auth/session/session.service';
import { PlatformAdminModule } from '../../admin-service/platform-admin/platform-admin.module';
import { PlatformService } from '../../admin-service/platform-admin/platform.service';
import { PrismaModule } from '../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { RedisModule } from '../../../libs/cache/redis.module';
import { OrganisationModule } from './organisation.module';

const describeStack = describeWithDatabaseAndRedis('Organisation lifecycle');

/**
 * Organisation / institute profile setup and the platform admin's review
 * (approve, reject, suspend, reinstate) over HTTP - real Postgres, no mocks.
 */
describeStack('Organisation lifecycle (HTTP)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let redis: Redis;
  let platform: PlatformService;

  const suffix = randomUUID().replace(/-/g, '').slice(0, 10);
  const tag = (key: string) => `lc${key}${suffix}`;
  const PASSWORD = 'OrgLifecycle@123';

  const userIds: string[] = [];
  const orgIds: string[] = [];
  const institutionIds: string[] = [];
  const adminIds: string[] = [];
  const tokens: Record<string, string> = {};
  let orgAId = '';
  let orgBId = '';
  let pendingOrgId = '';
  let institutionId = '';
  let platformAdminEmail = '';

  const api = () => request(app.getHttpServer());
  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
  const decide = (
    kind: string,
    id: string,
    body: Record<string, unknown>,
    token = tokens.platform,
  ) =>
    api()
      .post(`/api/platform/organisations/${kind}/${id}/decision`)
      .set(bearer(token))
      .send(body);

  beforeAll(async () => {
    process.env.JWT_SECRET ||= 'org-lifecycle-spec-secret';

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        PrismaModule,
        AuditModule,
        NotificationsModule,
        RedisModule,
        AuthModule,
        OrganisationModule,
        PlatformAdminModule,
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();

    prisma = app.get(PrismaService);
    redis = app.get(REDIS_CLIENT);
    platform = app.get(PlatformService);
    const sessions = app.get(SessionService, { strict: false });
    const platformAuth = app.get(PlatformAdminAuthService, { strict: false });

    const createUser = async (key: string, accountType: string) => {
      const email = `${tag(key)}@iihub.test`;
      const user = await prisma.user.create({
        data: {
          fullName: `LC ${key}`,
          firstName: 'LC',
          email,
          username: `${tag(key)}`.toLowerCase().replace(/[^a-z0-9._]/g, '') + '.x',
          consentAt: new Date(),
          accountType,
          accountState: 'active',
          emailVerified: true,
        },
        select: { id: true },
      });
      userIds.push(user.id);
      tokens[key] = (await sessions.createSession(user.id)).accessToken;
      return user.id;
    };

    const individual = await createUser('indiv', 'individual');
    void individual;
    const adminA = await createUser('orga', 'organization');
    const adminB = await createUser('orgb', 'organization');
    const adminInst = await createUser('inst', 'institution');

    const orgA = await prisma.organization.create({
      data: { legalName: `Lifecycle A ${suffix}`, slug: tag('sa'), domain: `${tag('a')}.test`, orgType: 'startup', status: 'approved', verified: true },
      select: { id: true },
    });
    const orgB = await prisma.organization.create({
      data: { legalName: `Lifecycle B ${suffix}`, slug: tag('sb'), domain: `${tag('b')}.test`, orgType: 'sme', status: 'approved', verified: true },
      select: { id: true },
    });
    const pending = await prisma.organization.create({
      data: { legalName: `Lifecycle Pending ${suffix}`, slug: tag('sp'), domain: `${tag('p')}.test`, orgType: 'startup', status: 'pending_approval' },
      select: { id: true },
    });
    const institution = await prisma.institution.create({
      data: { name: `Lifecycle College ${suffix}`, slug: tag('sc'), type: 'college', status: 'approved', domain: `${tag('c')}.test`, verified: true },
      select: { institutionId: true },
    });
    orgAId = orgA.id;
    orgBId = orgB.id;
    pendingOrgId = pending.id;
    institutionId = institution.institutionId;
    orgIds.push(orgA.id, orgB.id, pending.id);
    institutionIds.push(institution.institutionId);

    await prisma.orgMember.createMany({
      data: [
        { orgId: orgA.id, userId: adminA, role: 'admin', status: 'active' },
        { orgId: orgB.id, userId: adminB, role: 'admin', status: 'active' },
      ],
    });
    await prisma.institutionMember.create({
      data: { institutionId, userId: adminInst, role: 'admin', status: 'active' },
    });

    platformAdminEmail = `${tag('pa')}@iihub.test`;
    const platformAdmin = await prisma.platformAdmin.create({
      data: { email: platformAdminEmail, fullName: 'LC Platform', passwordHash: bcrypt.hashSync(PASSWORD, 10), role: 'super_admin', status: 'active' },
      select: { id: true },
    });
    const suspendedAdmin = await prisma.platformAdmin.create({
      data: { email: `${tag('ps')}@iihub.test`, fullName: 'LC Suspended', passwordHash: bcrypt.hashSync(PASSWORD, 10), role: 'super_admin', status: 'suspended' },
      select: { id: true },
    });
    adminIds.push(platformAdmin.id, suspendedAdmin.id);
    tokens.platform = await platformAuth.issueAccessToken(platformAdmin.id);
  }, 60000);

  afterAll(async () => {
    await prisma.orgMember.deleteMany({ where: { orgId: { in: orgIds } } });
    await prisma.institutionMember.deleteMany({ where: { institutionId: { in: institutionIds } } });
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await prisma.institution.deleteMany({ where: { institutionId: { in: institutionIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.platformAdmin.deleteMany({ where: { id: { in: adminIds } } });
    await redis.quit();
    await app.close();
  }, 60000);

  describe('profile setup (GET / PUT /api/org/profile)', () => {
    it('needs a session and an organisation or institution account', async () => {
      await api().get('/api/org/profile').expect(401);
      await api().get('/api/org/profile').set(bearer(tokens.indiv)).expect(403);
    });

    it('starts empty and reports what is missing', async () => {
      const res = await api().get('/api/org/profile').set(bearer(tokens.orga)).expect(200);
      expect(res.body).toMatchObject({
        kind: 'organization',
        id: orgAId,
        status: 'approved',
        verified: true,
        completeness: { percent: 0 },
      });
      expect(res.body.completeness.missing).toEqual(
        expect.arrayContaining(['about', 'city', 'website', 'industry', 'sizeBand']),
      );
    });

    it('saves a profile, trims it, and reports it complete', async () => {
      const res = await api()
        .put('/api/org/profile')
        .set(bearer(tokens.orga))
        .send({
          about: '  We build research tools.  ',
          city: 'Kochi',
          website: 'https://acme.example',
          industry: 'Software',
          sizeBand: '11-50',
          foundedYear: 2019,
          tagline: 'Tools for builders',
          contactEmail: 'hello@acme.example',
        })
        .expect(200);
      expect(res.body.profile).toMatchObject({
        about: 'We build research tools.',
        city: 'Kochi',
        sizeBand: '11-50',
        foundedYear: 2019,
      });
      expect(res.body.completeness).toEqual({ percent: 100, missing: [] });

      const again = await api().get('/api/org/profile').set(bearer(tokens.orga)).expect(200);
      expect(again.body.profile.tagline).toBe('Tools for builders');
    });

    it('an empty string clears a field and an omitted one is left alone', async () => {
      const res = await api()
        .put('/api/org/profile')
        .set(bearer(tokens.orga))
        .send({ tagline: '' })
        .expect(200);
      expect(res.body.profile.tagline).toBeNull();
      expect(res.body.profile.city).toBe('Kochi');
    });

    it('never touches another organisation', async () => {
      const res = await api().get('/api/org/profile').set(bearer(tokens.orgb)).expect(200);
      expect(res.body.id).toBe(orgBId);
      expect(res.body.profile.about).toBeNull();
    });

    it('refuses bad values and fields that do not apply', async () => {
      const send = (body: Record<string, unknown>, token = tokens.orga) =>
        api().put('/api/org/profile').set(bearer(token)).send(body);

      await send({ website: 'not a url' }).expect(400);
      await send({ sizeBand: '5 people' }).expect(400);
      await send({ foundedYear: 1700 }).expect(400);
      await send({ contactEmail: 'nope' }).expect(400);
      await send({ unknownField: 'x' }).expect(400);
      const wrongKind = await send({ accreditation: 'NAAC A' }).expect(400);
      expect(wrongKind.body.message).toMatch(/does not apply to a company/);
      const forInstitute = await send({ tagline: 'Hi' }, tokens.inst).expect(400);
      expect(forInstitute.body.message).toMatch(/does not apply to a institute/);
    });

    it('an institute saves its own fields', async () => {
      const res = await api()
        .put('/api/org/profile')
        .set(bearer(tokens.inst))
        .send({ about: 'A college.', city: 'Chennai', state: 'Tamil Nadu', website: 'https://college.example', accreditation: 'NAAC A', establishedYear: 1965 })
        .expect(200);
      expect(res.body).toMatchObject({ kind: 'institution', id: institutionId });
      expect(res.body.profile).toMatchObject({ state: 'Tamil Nadu', accreditation: 'NAAC A', establishedYear: 1965 });
      expect(res.body.completeness.percent).toBe(100);
    });
  });

  describe('public pages (GET /api/pages/:kind/:slug)', () => {
    const open = (kind: string, slug: string, token: string) =>
      api().get(`/api/pages/${kind}/${slug}`).set(bearer(token));

    it('needs a session', async () => {
      await api().get(`/api/pages/organization/${tag('sa')}`).expect(401);
    });

    it('every signed-in user can open an approved page, whatever their account type', async () => {
      for (const token of [tokens.indiv, tokens.orgb, tokens.inst]) {
        const res = await open('organization', tag('sa'), token).expect(200);
        expect(res.body).toMatchObject({ kind: 'organization', id: orgAId, slug: tag('sa'), verified: true });
      }
      const inst = await open('institution', tag('sc'), tokens.indiv).expect(200);
      expect(inst.body).toMatchObject({ kind: 'institution', id: institutionId });
    });

    it('shows the profile, and nothing that belongs to the owner', async () => {
      const res = await open('organization', tag('sa'), tokens.indiv).expect(200);
      expect(res.body.profile).toMatchObject({ city: 'Kochi', industry: 'Software' });
      expect(res.body).not.toHaveProperty('completeness');
      expect(res.body).not.toHaveProperty('statusReason');
      expect(res.body).not.toHaveProperty('status');
    });

    it('tells only the own admin of a page that they can manage it', async () => {
      expect((await open('organization', tag('sa'), tokens.orga).expect(200)).body.canManage).toBe(true);
      expect((await open('organization', tag('sa'), tokens.orgb).expect(200)).body.canManage).toBe(false);
      expect((await open('organization', tag('sa'), tokens.indiv).expect(200)).body.canManage).toBe(false);
      expect((await open('institution', tag('sc'), tokens.inst).expect(200)).body.canManage).toBe(true);
    });

    it('answers 404 for a pending, unknown or wrong-kind page', async () => {
      await open('organization', tag('sp'), tokens.indiv).expect(404);
      await open('organization', 'no-such-page', tokens.indiv).expect(404);
      await open('institution', tag('sa'), tokens.indiv).expect(404);
      await open('school', tag('sa'), tokens.indiv).expect(404);
    });

    it('a suspended page disappears for visitors and comes back when reinstated', async () => {
      await decide('organization', orgBId, { action: 'suspend', reason: 'check' }).expect(200);
      await open('organization', tag('sb'), tokens.indiv).expect(404);
      await decide('organization', orgBId, { action: 'reinstate' }).expect(200);
      await open('organization', tag('sb'), tokens.indiv).expect(200);
    });

    it('the owner profile route shows the link to the page', async () => {
      const res = await api().get('/api/org/profile').set(bearer(tokens.orga)).expect(200);
      expect(res.body.slug).toBe(tag('sa'));
    });
  });

  describe('platform admin', () => {
    it('validates the sign-in: right password, wrong password, suspended, unknown', async () => {
      const ok = await platform.validateLogin(platformAdminEmail, PASSWORD);
      expect(ok?.email).toBe(platformAdminEmail);
      expect(await platform.validateLogin(platformAdminEmail, 'wrong')).toBeNull();
      expect(await platform.validateLogin(`${tag('ps')}@iihub.test`, PASSWORD)).toBeNull();
      expect(await platform.validateLogin(`nobody${suffix}@iihub.test`, PASSWORD)).toBeNull();
    });

    it('the review routes need a platform token, not a user session', async () => {
      await api().get('/api/platform/organisations').expect(401);
      await api().get('/api/platform/organisations').set(bearer(tokens.orga)).expect(403);
    });

    it('lists organisations and institutes, filtered by status and kind', async () => {
      const pending = await api()
        .get('/api/platform/organisations')
        .query({ status: 'pending_approval', q: suffix })
        .set(bearer(tokens.platform))
        .expect(200);
      expect(pending.body.items.map((i: { id: string }) => i.id)).toEqual([pendingOrgId]);

      const institutes = await api()
        .get('/api/platform/organisations')
        .query({ kind: 'institution', q: suffix })
        .set(bearer(tokens.platform))
        .expect(200);
      expect(institutes.body.items.map((i: { id: string }) => i.id)).toEqual([institutionId]);

      await api()
        .get('/api/platform/organisations')
        .query({ status: 'bogus' })
        .set(bearer(tokens.platform))
        .expect(400);
    });

    it('walks pending -> rejected -> approved -> suspended -> approved', async () => {
      // reject and suspend must give a reason
      await decide('organization', pendingOrgId, { action: 'reject' }).expect(400);

      const rejected = await decide('organization', pendingOrgId, {
        action: 'reject',
        reason: 'Website does not match the domain',
      }).expect(200);
      expect(rejected.body).toMatchObject({
        status: 'rejected',
        statusReason: 'Website does not match the domain',
      });

      // a second look: approve clears the reason
      const approved = await decide('organization', pendingOrgId, { action: 'approve' }).expect(200);
      expect(approved.body).toMatchObject({ status: 'approved', statusReason: null });

      await decide('organization', pendingOrgId, { action: 'suspend' }).expect(400);
      const suspended = await decide('organization', pendingOrgId, {
        action: 'suspend',
        reason: 'Reported for impersonation',
      }).expect(200);
      expect(suspended.body.status).toBe('suspended');

      // not allowed from here: only reinstate brings it back
      await decide('organization', pendingOrgId, { action: 'approve' }).expect(409);
      await decide('organization', pendingOrgId, { action: 'suspend', reason: 'again' }).expect(409);

      const back = await decide('organization', pendingOrgId, { action: 'reinstate' }).expect(200);
      expect(back.body).toMatchObject({ status: 'approved', statusReason: null });

      const row = await prisma.organization.findUnique({ where: { id: pendingOrgId } });
      expect(row).toMatchObject({ status: 'approved', rejectionReason: null });
    });

    it('records every decision in the audit log', async () => {
      const rows = await prisma.auditLog.findMany({
        where: { entityId: pendingOrgId, entityType: 'organization' },
        orderBy: { timestamp: 'asc' },
      });
      expect(rows.map((r) => r.action)).toEqual(['reject', 'approve', 'suspend', 'approve']);
      expect(rows.every((r) => r.actorType === 'admin')).toBe(true);
      expect(rows[0].newValue).toMatchObject({ status: 'rejected', reason: 'Website does not match the domain' });
    });

    it('works the same for an institute, and refuses unknown targets', async () => {
      const res = await decide('institution', institutionId, {
        action: 'suspend',
        reason: 'Accreditation lapsed',
      }).expect(200);
      expect(res.body.status).toBe('suspended');
      await decide('institution', institutionId, { action: 'reinstate' }).expect(200);

      await decide('organization', randomUUID(), { action: 'approve' }).expect(404);
      await decide('school', pendingOrgId, { action: 'approve' }).expect(404);
      await decide('organization', 'not-a-uuid', { action: 'approve' }).expect(400);
      await decide('organization', pendingOrgId, { action: 'delete' }).expect(400);
    });

    it('a user session cannot decide', async () => {
      await decide('organization', orgAId, { action: 'suspend', reason: 'x' }, tokens.orga).expect(403);
      await api()
        .post(`/api/platform/organisations/organization/${orgAId}/decision`)
        .send({ action: 'suspend', reason: 'x' })
        .expect(401);
    });
  });
});
