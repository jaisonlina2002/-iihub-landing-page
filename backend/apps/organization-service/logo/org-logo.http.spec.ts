// Loaded first so a local DATABASE_URL / REDIS_HOST is visible to the gate.
import 'dotenv/config';

import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';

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
import type { ScanVerdict } from '../../../libs/storage/malware-scanner';
import { MALWARE_SCANNER } from '../../../libs/storage/malware-scanner';
import { LogoModule } from './logo.module';
import { OrganisationModule } from '../organisation/organisation.module';
import { PrismaModule } from '../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { RedisModule } from '../../../libs/cache/redis.module';
import { AuditModule } from '../../../libs/audit/audit.module';
import { AuthModule } from '../../identity-service/auth/auth.module';
import { SessionService } from '../../identity-service/auth/session/session.service';
import { LogoScanService } from './logo-scan.service';

/**
 * The logo pipeline over real HTTP (Postgres + Redis + a programmable
 * scanner): upload -> quarantine -> the scanner decides -> the page shows
 * the logo only when the scan is clean. Individuals cannot reach the routes,
 * and cross-account reads land on 404 - which is all anyone learns.
 */
const describeStack = describeWithDatabaseAndRedis(
  'Organisation and institution logos over HTTP (Phase 4)',
);

const noOpOtp: OtpProvider = {
  name: 'noop-otp',
  sendEmail: jest.fn(async () => undefined),
  sendSms: jest.fn(async () => undefined),
};

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
const GIF = Buffer.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]);

describeStack('Organisation and institution logos over HTTP (Phase 4)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let redis: Redis;
  let orgUser: { userId: string; token: string };
  let instUser: { userId: string; token: string };
  let orgId: string;
  let instId: string;
  const userIds: string[] = [];
  /** What the fake scanner answers next; the upload flips the logo to it. */
  let verdict: ScanVerdict = 'unavailable';

  const suffix = randomUUID().replace(/-/g, '').slice(0, 12);

  beforeAll(async () => {
    process.env.JWT_SECRET ||= 'logo-integration-secret';
    process.env.POST_ATTACHMENTS_DIR ||= `var/test-attachments-${suffix}`;

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        PrismaModule,
        AuditModule,
        RedisModule,
        AuthModule,
        OrganisationModule,
        LogoModule,
      ],
    })
      .overrideProvider(OTP_PROVIDER)
      .useValue(noOpOtp)
      .overrideProvider(MALWARE_SCANNER)
      .useValue({ scan: async (_content: Readable) => verdict })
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
          fullName: `Logo ${key}`,
          firstName: 'Logo',
          email: `${key}-${suffix}@logo.test`,
          username: `${(key + suffix).toLowerCase()}.l`,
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

    orgUser = await createUser('orgadmin', 'organization');
    instUser = await createUser('instadmin', 'institution');

    const org = await prisma.organization.create({
      data: {
        legalName: `Logo Org ${suffix}`,
        domain: `logo-org-${suffix}.test`,
        orgType: 'company',
        status: 'approved',
        verified: true,
        slug: `logo-org-${suffix}`,
      },
      select: { id: true },
    });
    orgId = org.id;
    await prisma.orgMember.create({
      data: { orgId, userId: orgUser.userId, role: 'admin', status: 'active' },
    });

    const inst = await prisma.institution.create({
      data: {
        name: `Logo College ${suffix}`,
        type: 'college',
        status: 'approved',
        verified: true,
        slug: `logo-inst-${suffix}`,
      },
      select: { institutionId: true },
    });
    instId = inst.institutionId;
    await prisma.institutionMember.create({
      data: { institutionId: instId, userId: instUser.userId, role: 'admin', status: 'active' },
    });
  }, 60000);

  afterAll(async () => {
    await prisma.orgLogo.deleteMany({ where: { accountId: { in: [orgId, instId] } } });
    await prisma.orgMember.deleteMany({ where: { orgId } });
    await prisma.institutionMember.deleteMany({ where: { institutionId: instId } });
    await prisma.organization.deleteMany({ where: { id: orgId } });
    await prisma.institution.deleteMany({ where: { institutionId: instId } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await redis.quit();
    await app.close();
  }, 60000);

  const api = () => request(app.getHttpServer());
  /** What the async worker does every 2 seconds. */
  // Only this suite's logos: other suites run in parallel on the same database.
  const scanNow = async () => {
    const mine = await prisma.orgLogo.findMany({ where: { accountId: { in: [orgId, instId] } }, select: { id: true } });
    return app.get(LogoScanService).scanDue(500, mine.map((l) => l.id));
  };
  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

  it('uploads a logo, keeps it pending while the scanner is unavailable, then goes live when the scan is clean', async () => {
    verdict = 'unavailable';
    const first = await api()
      .post('/api/org/logo')
      .set(bearer(orgUser.token))
      .attach('file', PNG, { filename: 'logo.png', contentType: 'image/png' })
      .expect(201);
    expect(first.body).toEqual({ status: 'pending' });

    const status = await api()
      .get('/api/org/logo')
      .set(bearer(orgUser.token))
      .expect(200);
    expect(status.body).toMatchObject({ status: 'pending', fileName: 'logo.png', contentType: 'image/png' });

    // A GIF is not on the allowlist.
    await api()
      .post('/api/org/logo')
      .set(bearer(orgUser.token))
      .attach('file', GIF, { filename: 'logo.gif', contentType: 'image/gif' })
      .expect(400);

    // The scanner is down: the background scan keeps it pending.
    await scanNow();
    expect((await api().get('/api/org/logo').set(bearer(orgUser.token)).expect(200)).body.status).toBe('pending');

    // When the scanner can look at it, the same upload goes live.
    verdict = 'clean';
    const second = await api()
      .post('/api/org/logo')
      .set(bearer(orgUser.token))
      .attach('file', PNG, { filename: 'logo.png', contentType: 'image/png' })
      .expect(201);
    expect(second.body).toEqual({ status: 'pending' });
    await scanNow();

    const live = await api().get(`/api/pages/organization/logo-org-${suffix}/logo`)
      .set(bearer(orgUser.token))
      .expect(200);
    expect(live.headers['content-type']).toContain('image/png');
    expect(live.body.length).toBeGreaterThan(0);

    const page = await api()
      .get(`/api/pages/organization/logo-org-${suffix}`)
      .set(bearer(orgUser.token))
      .expect(200);
    expect(page.body.logoUrl).toBe(`/api/pages/organization/logo-org-${suffix}/logo`);
  });

  it('keeps the institution its own logo, and isolates it from the organisation', async () => {
    verdict = 'clean';
    await api()
      .post('/api/org/logo')
      .set(bearer(instUser.token))
      .attach('file', PNG, { filename: 'college.png', contentType: 'image/png' })
      .expect(201);
    await scanNow();

    const status = await api()
      .get('/api/org/logo')
      .set(bearer(instUser.token))
      .expect(200);
    expect(status.body).toMatchObject({ status: 'clean', fileName: 'college.png' });

    // The organisation's logo is not served under the institution's slug.
    await api()
      .get(`/api/pages/institution/logo-org-${suffix}/logo`)
      .set(bearer(orgUser.token))
      .expect(404);
  });

  it('refuses individuals: they get 403 from the account-types rule', async () => {
    const individual = await prisma.user.create({
      data: {
        fullName: 'Logo Individual',
        firstName: 'Logo',
        email: `individual-${suffix}@logo.test`,
        username: `logoind${suffix}`.toLowerCase().replace(/[^a-z0-9._]/g, '') + '.i',
        consentAt: new Date(),
        accountType: 'individual',
        accountState: 'active',
        emailVerified: true,
      },
      select: { id: true },
    });
    userIds.push(individual.id);
    const session = await app.get(SessionService).createSession(individual.id);

    await api()
      .post('/api/org/logo')
      .set(bearer(session.accessToken))
      .attach('file', PNG, { filename: 'logo.png', contentType: 'image/png' })
      .expect(403);
  });

  it('an infected logo is never shown and says so to its admin', async () => {
    verdict = 'infected';
    await api()
      .post('/api/org/logo')
      .set(bearer(orgUser.token))
      .attach('file', PNG, { filename: 'bad.png', contentType: 'image/png' })
      .expect(201);
    await scanNow();

    expect((await api().get('/api/org/logo').set(bearer(orgUser.token)).expect(200)).body.status).toBe('infected');
    await api().get(`/api/pages/organization/logo-org-${suffix}/logo`).set(bearer(orgUser.token)).expect(404);
  });

  it('deletes the logo: status 204, the public route then 404s', async () => {
    verdict = 'clean';
    await api()
      .post('/api/org/logo')
      .set(bearer(orgUser.token))
      .attach('file', PNG, { filename: 'logo2.png', contentType: 'image/png' })
      .expect(201);
    await scanNow();

    await api()
      .delete('/api/org/logo')
      .set(bearer(orgUser.token))
      .expect(204);

    await api()
      .get(`/api/pages/organization/logo-org-${suffix}/logo`)
      .set(bearer(orgUser.token))
      .expect(404);
    await api()
      .get('/api/org/logo')
      .set(bearer(orgUser.token))
      .expect(404);
  });
});
