// Loaded first so a local DATABASE_URL / REDIS_HOST is visible to the gate.
import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { describe, expect, it, jest } from '@jest/globals';
import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  INestApplication,
  Post,
  Req,
} from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import Redis from 'ioredis';
import request from 'supertest';
import { App } from 'supertest/types';

import { describeWithDatabaseAndRedis } from '../../../../test/support/integration-gates';
import { AuditModule } from '../../../../libs/audit/audit.module';
import { OTP_PROVIDER } from '../../otp/otp.constants';
import type { OtpProvider } from '../../otp/otp-provider.interface';
import { PrismaModule } from '../../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../../libs/database/postgres/prisma.service';
import { REDIS_CLIENT } from '../../../../libs/cache/redis.constants';
import { RedisModule } from '../../../../libs/cache/redis.module';
import { AuthModule } from '../auth.module';
import { PlatformAdminAuthService } from './platform-admin-auth.service';
import { FORBIDDEN_MESSAGE } from './rbac.constants';
import { InstitutionAdmin, OrgAdmin, PlatformAdmin } from './rbac.decorators';
import { Public } from '../session/session.decorators';
import { SESSION_EXPIRED_MESSAGE } from '../session/session.constants';
import { SessionService } from '../session/session.service';
import type { AuthorizedRequest } from './rbac.types';

@Controller('api/probe')
class RbacProbeController {
  @Get('session')
  sessionProbe(@Req() req: AuthorizedRequest): unknown {
    return { userId: req.auth?.userId, scope: req.rbac ?? null };
  }

  @OrgAdmin()
  @Get('org')
  orgGet(@Req() req: AuthorizedRequest): unknown {
    return { orgId: req.rbac?.orgId ?? null };
  }

  @OrgAdmin()
  @HttpCode(HttpStatus.OK)
  @Post('org')
  orgPost(@Req() req: AuthorizedRequest): unknown {
    return { orgId: req.rbac?.orgId ?? null };
  }

  @InstitutionAdmin()
  @Get('inst')
  inst(@Req() req: AuthorizedRequest): unknown {
    return { institutionId: req.rbac?.institutionId ?? null };
  }

  @Public()
  @PlatformAdmin()
  @Get('platform')
  platform(@Req() req: AuthorizedRequest): unknown {
    return { adminId: req.platformAdmin?.adminId ?? null };
  }
}

const describeStack = describeWithDatabaseAndRedis('RBAC matrix over HTTP (M2-4-02)');

const noOpOtp: OtpProvider = {
  name: 'noop-otp',
  sendEmail: jest.fn(async () => undefined),
  sendSms: jest.fn(async () => undefined),
};

describeStack('RBAC matrix over HTTP (M2-4-02)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let redis: Redis;
  let sessions: SessionService;
  let platformAuth: PlatformAdminAuthService;

  const suffix = randomUUID().replace(/-/g, '').slice(0, 12);
  const tag = (prefix: string) => `${prefix}-${suffix}`;
  const emails: string[] = [];
  const userIds: string[] = [];
  const orgIds: string[] = [];
  const institutionIds: string[] = [];
  const platformAdminIds: string[] = [];

  const tokens: Record<string, string> = {};

  beforeAll(async () => {
    process.env.JWT_SECRET ||= 'rbac-integration-secret';

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        PrismaModule,
        AuditModule,
        RedisModule,
        AuthModule,
      ],
      controllers: [RbacProbeController],
    })
      .overrideProvider(OTP_PROVIDER)
      .useValue(noOpOtp)
      .compile();

    app = moduleRef.createNestApplication();
    await app.init();

    prisma = app.get(PrismaService);
    redis = app.get(REDIS_CLIENT);
    sessions = app.get(SessionService);
    platformAuth = app.get(PlatformAdminAuthService);

    const createUser = async (
      key: string,
      accountType: string,
      accountState: string,
    ): Promise<string> => {
      const email = `${tag(key)}@iihub.test`;
      emails.push(email);
      const user = await prisma.user.create({
        data: {
          fullName: `RBAC ${key}`,
          firstName: 'RBAC',
          email,
          username: tag(key).toLowerCase().replace(/[^a-z0-9._]/g, '') + '.x',
          consentAt: new Date(),
          accountType,
          accountState,
          emailVerified: true,
        },
        select: { id: true },
      });
      userIds.push(user.id);
      tokens[key] = (await sessions.createSession(user.id)).accessToken;
      return user.id;
    };

    await createUser('indiv', 'individual', 'active');
    const orgAUser = await createUser('orgadma', 'organization', 'active');
    const orgBUser = await createUser('orgadmb', 'organization', 'active');
    const pendingUser = await createUser('orgpend', 'organization', 'pending_approval');
    const instUser = await createUser('instadm', 'institution', 'active');

    const orgA = await prisma.organization.create({
      data: { legalName: `Org A ${suffix}`, domain: tag('orga') + '.test', orgType: 'company', status: 'approved', verified: true },
      select: { id: true },
    });
    const orgB = await prisma.organization.create({
      data: { legalName: `Org B ${suffix}`, domain: tag('orgb') + '.test', orgType: 'startup', status: 'approved', verified: true },
      select: { id: true },
    });
    const orgC = await prisma.organization.create({
      data: { legalName: `Org C ${suffix}`, domain: tag('orgc') + '.test', orgType: 'company', status: 'pending_approval', verified: false },
      select: { id: true },
    });
    orgIds.push(orgA.id, orgB.id, orgC.id);

    const inst = await prisma.institution.create({
      data: { name: `College ${suffix}`, type: 'college', status: 'approved', domain: tag('col') + '.test', verified: true },
      select: { institutionId: true },
    });
    institutionIds.push(inst.institutionId);

    await prisma.orgMember.createMany({
      data: [
        { orgId: orgA.id, userId: orgAUser, role: 'admin', status: 'active' },
        { orgId: orgB.id, userId: orgBUser, role: 'admin', status: 'active' },
        { orgId: orgC.id, userId: pendingUser, role: 'admin', status: 'active' },
      ],
    });
    await prisma.institutionMember.create({
      data: { institutionId: inst.institutionId, userId: instUser, role: 'admin', status: 'active' },
    });

    const activeAdmin = await prisma.platformAdmin.create({
      data: { email: tag('padm') + '@iihub.test', fullName: 'Probe Admin', passwordHash: 'unused', role: 'super_admin', status: 'active' },
      select: { id: true },
    });
    const suspendedAdmin = await prisma.platformAdmin.create({
      data: { email: tag('psusp') + '@iihub.test', fullName: 'Suspended Admin', passwordHash: 'unused', role: 'super_admin', status: 'suspended' },
      select: { id: true },
    });
    platformAdminIds.push(activeAdmin.id, suspendedAdmin.id);
    tokens.platform = await platformAuth.issueAccessToken(activeAdmin.id);
    tokens.platformSuspended = await platformAuth.issueAccessToken(suspendedAdmin.id);
    tokens.userAsPlatform = await sessions.createSession(orgAUser).then((s) => s.accessToken);
  }, 60000);

  afterAll(async () => {
    await prisma.orgMember.deleteMany({ where: { orgId: { in: orgIds } } });
    await prisma.institutionMember.deleteMany({ where: { institutionId: { in: institutionIds } } });
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await prisma.institution.deleteMany({ where: { institutionId: { in: institutionIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.platformAdmin.deleteMany({ where: { id: { in: platformAdminIds } } });
    await redis.quit();
    await app.close();
  }, 60000);

  const api = () => request(app.getHttpServer());
  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

  describe('401 when not signed in (DO.4)', () => {
    it('a session route without a token gets the shared 401 body', async () => {
      await api()
        .get('/api/probe/session')
        .expect(401)
        .expect(({ body }) => {
          expect(body).toEqual({ message: SESSION_EXPIRED_MESSAGE });
        });
    });

    it('a platform route without any credential gets 401 Authentication required', async () => {
      await api()
        .get('/api/probe/platform')
        .expect(401)
        .expect(({ body }) => {
          expect(body).toEqual({
            statusCode: 401,
            message: 'Authentication required',
            error: 'Unauthorized',
          });
        });
    });
  });

  describe('200 otherwise, with the session-resolved scope', () => {
    it('a signed-in individual reaches plain session routes', async () => {
      const { body } = await api()
        .get('/api/probe/session')
        .set(bearer(tokens.indiv))
        .expect(200);
      expect(body.scope).toBeNull();
    });

    it('an org admin acts as their own organisation (org A)', async () => {
      const { body } = await api()
        .get('/api/probe/org')
        .set(bearer(tokens.orgadma))
        .expect(200);
      expect(body.orgId).toBe(orgIds[0]);
    });

    it('org B resolves to org B - scopes never bleed', async () => {
      const { body } = await api()
        .get('/api/probe/org')
        .set(bearer(tokens.orgadmb))
        .expect(200);
      expect(body.orgId).toBe(orgIds[1]);
    });

    it('an institution admin resolves their institution', async () => {
      const { body } = await api()
        .get('/api/probe/inst')
        .set(bearer(tokens.instadm))
        .expect(200);
      expect(body.institutionId).toBe(institutionIds[0]);
    });

    it('the platform-admin bearer token is accepted', async () => {
      const { body } = await api()
        .get('/api/probe/platform')
        .set(bearer(tokens.platform))
        .expect(200);
      expect(body.adminId).toBe(platformAdminIds[0]);
    });

    it('the platform-admin cookie is accepted', async () => {
      const { body } = await api()
        .get('/api/probe/platform')
        .set('Cookie', `i2hub_pa=${encodeURIComponent(tokens.platform)}`)
        .expect(200);
      expect(body.adminId).toBe(platformAdminIds[0]);
    });
  });

  describe('403 when not allowed (DO.4)', () => {
    const forbidden = (res: { body: unknown }): void => {
      expect(res.body).toEqual({
        statusCode: 403,
        message: FORBIDDEN_MESSAGE,
        error: 'Forbidden',
      });
    };

    it('an individual cannot reach organisation routes', async () => {
      await api()
        .get('/api/probe/org')
        .set(bearer(tokens.indiv))
        .expect(403)
        .expect(forbidden);
    });

    it('an individual cannot reach institution routes', async () => {
      await api()
        .get('/api/probe/inst')
        .set(bearer(tokens.indiv))
        .expect(403)
        .expect(forbidden);
    });

    it('an org admin cannot reach institution routes', async () => {
      await api()
        .get('/api/probe/inst')
        .set(bearer(tokens.orgadma))
        .expect(403)
        .expect(forbidden);
    });

    it('an institution admin cannot reach organisation routes', async () => {
      await api()
        .get('/api/probe/org')
        .set(bearer(tokens.instadm))
        .expect(403)
        .expect(forbidden);
    });

    it('TC_AUTH_004: a pending_approval org owner gets 403 on org actions', async () => {
      await api()
        .get('/api/probe/org')
        .set(bearer(tokens.orgpend))
        .expect(403)
        .expect(forbidden);
    });

    it('org A cannot touch org B: a mismatching body orgId is refused', async () => {
      await api()
        .post('/api/probe/org')
        .set(bearer(tokens.orgadma))
        .send({ orgId: orgIds[1] })
        .expect(403)
        .expect(forbidden);
    });

    it('org A cannot touch org B: a mismatching query orgId is refused', async () => {
      await api()
        .get('/api/probe/org')
        .query({ orgId: orgIds[1] })
        .set(bearer(tokens.orgadma))
        .expect(403)
        .expect(forbidden);
    });

    it('the matching body orgId is allowed', async () => {
      const { body } = await api()
        .post('/api/probe/org')
        .set(bearer(tokens.orgadma))
        .send({ orgId: orgIds[0] })
        .expect(200);
      expect(body.orgId).toBe(orgIds[0]);
    });

    it('a normal user token never works on the platform route', async () => {
      await api()
        .get('/api/probe/platform')
        .set(bearer(tokens.userAsPlatform))
        .expect(403)
        .expect(forbidden);
    });

    it('a suspended platform admin is refused', async () => {
      await api()
        .get('/api/probe/platform')
        .set(bearer(tokens.platformSuspended))
        .expect(403)
        .expect(forbidden);
    });
  });
});
