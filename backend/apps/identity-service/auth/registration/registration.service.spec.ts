// Loaded first so a local DATABASE_URL is visible to the gate below.
import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { jest } from '@jest/globals';
import { ConflictException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { compare } from 'bcryptjs';

import { describeWithDatabaseAndRedis } from '../../../../test/support/integration-gates';
import { AuditModule } from '../../../../libs/audit/audit.module';
import { AuditService } from '../../../../libs/audit/audit.service';
import { OtpService } from '../../otp/otp.service';
import { PrismaModule } from '../../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../../libs/database/postgres/prisma.service';
import type { RegisterDto } from '../dto/register.dto';
import { REGISTRATION_MESSAGES, TERMS_VERSION } from './registration.constants';
import { RegistrationService } from './registration.service';

const describeDb = describeWithDatabaseAndRedis('RegistrationService');

describeDb('RegistrationService (Postgres)', () => {
  let module: TestingModule;
  let registration: RegistrationService;
  let prisma: PrismaService;
  let audit: AuditService;

  const otp = {
    issue: jest.fn<OtpService['issue']>(),
  };

  // Phone must be unique per row (UNIQUE(users.phone)), and suites run in
  // parallel, so a random 10-digit number starting with 9: unique across
  // files and re-runs without a shared counter.
  const newMobile = () =>
    `9${Math.floor(Math.random() * 1e9)
      .toString()
      .padStart(9, '0')}`;

  const dto = (overrides: Partial<RegisterDto> = {}): RegisterDto => ({
    firstName: 'Aakash',
    lastName: 'S',
    email: `reg-${randomUUID()}@iihub.test`,
    mobile: newMobile(),
    password: 'Password@123',
    acceptTerms: true,
    ...overrides,
  });

  const rowsFor = (email: string) => prisma.user.count({ where: { email } });

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [PrismaModule, AuditModule],
      providers: [RegistrationService, { provide: OtpService, useValue: otp }],
    }).compile();

    registration = module.get(RegistrationService);
    prisma = module.get(PrismaService);
    audit = module.get(AuditService);
  }, 60000);

  beforeEach(() => {
    jest.restoreAllMocks();
    otp.issue.mockReset();
    otp.issue.mockResolvedValue(undefined);
  });

  // Rows are left behind on purpose: audit_log is append-only with a
  // RESTRICT FK to users, so a test user with audit history cannot be
  // deleted. Every test uses a unique email instead.
  afterAll(async () => {
    await module.close();
  });

  describe('register', () => {
    it('creates exactly one row, pending verification, with a bcrypt hash', async () => {
      const input = dto();
      const { userId, verification } = await registration.register(input);

      expect(verification).toBe('sent');
      expect(await rowsFor(input.email)).toBe(1);

      const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
      expect(user).toMatchObject({
        fullName: 'Aakash S',
        firstName: 'Aakash',
        lastName: 'S',
        email: input.email,
        authProvider: 'email',
        accountRole: [],
        accountState: 'pending_verification',
        emailVerified: false,
        accountType: 'individual',
        termsVersion: TERMS_VERSION,
        phone: `+91${input.mobile}`,
      });
      // T&C consent is stored (TC_AUTH_001 / DPDP): set at creation, never in the future.
      expect(user.consentAt).toBeInstanceOf(Date);
      expect(Math.abs(Date.now() - user.consentAt!.getTime())).toBeLessThan(60_000);
      expect(user.passwordHash).toMatch(/^\$2[aby]\$12\$/);
      expect(user.passwordHash).not.toContain(input.password);
      await expect(compare(input.password, user.passwordHash!)).resolves.toBe(true);
    });

    it('writes one audit event for the registration', async () => {
      const input = dto();
      const { userId } = await registration.register(input, {
        ipAddress: '203.0.113.7',
        userAgent: 'jest',
      });

      const events = await audit.listByTarget('user', userId);
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        actorId: userId,
        actorType: 'user',
        action: 'register',
        entityType: 'user',
        entityId: userId,
        ipAddress: '203.0.113.7',
        userAgent: 'jest',
        newValue: {
          email: input.email,
          accountState: 'pending_verification',
          termsAccepted: true,
          termsVersion: TERMS_VERSION,
        },
        result: 'success',
      });
    });

    it('sends the code to the email and the +91 mobile', async () => {
      const input = dto();
      await registration.register(input);

      expect(otp.issue).toHaveBeenCalledTimes(1);
      expect(otp.issue).toHaveBeenCalledWith(input.email, {
        mobile: `+91${input.mobile}`,
        name: 'Aakash',
      });
    });

    it('the same email twice -> 409, never a second row', async () => {
      const input = dto();
      const { userId } = await registration.register(input);

      const again = registration.register({
        ...input,
        firstName: 'Someone',
        lastName: 'Else',
      });

      await expect(again).rejects.toBeInstanceOf(ConflictException);
      await expect(again).rejects.toThrow(REGISTRATION_MESSAGES.DUPLICATE_EMAIL);
      expect(await rowsFor(input.email)).toBe(1);
      expect(await audit.listByTarget('user', userId)).toHaveLength(1);
      expect(otp.issue).toHaveBeenCalledTimes(1);
    });

    it('two simultaneous sign-ups with one email still give exactly one row', async () => {
      const input = dto();

      const results = await Promise.allSettled([
        registration.register(input),
        registration.register(input),
      ]);

      expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
      const rejected = results.find((r) => r.status === 'rejected') as PromiseRejectedResult;
      expect(rejected.reason).toBeInstanceOf(ConflictException);
      expect(await rowsFor(input.email)).toBe(1);
    });

    it('the same mobile twice -> 409 with the mobile message', async () => {
      const input = dto();
      await registration.register(input);

      const again = registration.register({
        ...input,
        email: `other-${randomUUID()}@iihub.test`,
      });

      await expect(again).rejects.toBeInstanceOf(ConflictException);
      await expect(again).rejects.toThrow(REGISTRATION_MESSAGES.DUPLICATE_MOBILE);
      expect(await rowsFor(input.email)).toBe(1);
    });

    it('rolls the row back if the audit event cannot be written', async () => {
      const input = dto();
      jest.spyOn(audit, 'logAction').mockRejectedValueOnce(new Error('audit down'));

      await expect(registration.register(input)).rejects.toThrow('audit down');

      expect(await rowsFor(input.email)).toBe(0);
      expect(otp.issue).not.toHaveBeenCalled();
    });

    it('keeps the account and reports "failed" when CPaaS cannot send the code', async () => {
      const input = dto();
      otp.issue.mockRejectedValueOnce(new Error('Otp delivery failed'));

      const result = await registration.register(input);

      expect(result.verification).toBe('failed');
      expect(await rowsFor(input.email)).toBe(1);
    });

    it('lets other database errors through untouched', async () => {
      const input = dto({ firstName: 'x'.repeat(76) }); // over VARCHAR(75)

      const attempt = registration.register(input);

      await expect(attempt).rejects.not.toBeInstanceOf(ConflictException);
      await expect(attempt).rejects.toBeDefined();
      expect(await rowsFor(input.email)).toBe(0);
    });
  });

  describe('completeEmailVerification - activating the account', () => {
    const registered = async () => {
      const input = dto();
      const { userId } = await registration.register(input);
      return { email: input.email, userId };
    };

    it('a verified individual -> active, email_verified = true', async () => {
      const { email, userId } = await registered();

      await expect(
        registration.completeEmailVerification(email),
      ).resolves.toMatchObject({
        id: userId,
        accountState: 'active',
      });
      await expect(
        prisma.user.findUniqueOrThrow({ where: { id: userId } }),
      ).resolves.toMatchObject({ emailVerified: true, accountState: 'active' });
    });

    it('verifying again changes nothing', async () => {
      const { email, userId } = await registered();
      await registration.completeEmailVerification(email);
      const before = await prisma.user.findUniqueOrThrow({ where: { id: userId } });

      await expect(
        registration.completeEmailVerification(email),
      ).resolves.toMatchObject({
        id: userId,
        accountState: 'active',
      });
      await expect(
        prisma.user.findUniqueOrThrow({ where: { id: userId } }),
      ).resolves.toMatchObject({ accountState: 'active', updatedAt: before.updatedAt });
    });

    it('returns null when no account uses the email', async () => {
      await expect(
        registration.completeEmailVerification(`nobody-${randomUUID()}@iihub.test`),
      ).resolves.toBeNull();
    });
  });

  describe('completePasswordReset - setting a password on a Google-only account', () => {
    it('sets the hash on an account that has no password and keeps Google sign-in', async () => {
      // A Google-only account: active, verified, no password, oauthSub present.
      const email = `google-${randomUUID()}@iihub.test`;
      const sub = `google-sub-${randomUUID()}`;
      const created = await prisma.user.create({
        data: {
          email,
          fullName: 'Google Person',
          firstName: 'Google',
          lastName: 'Person',
          username: `gp${randomUUID().replace(/-/g, '').slice(0, 10)}`,
          authProvider: 'google',
          oauthSub: sub,
          passwordHash: null,
          accountState: 'active',
          emailVerified: true,
          consentAt: new Date(),
        },
        select: { id: true },
      });

      await expect(
        registration.completePasswordReset(email, 'NewPassword@123'),
      ).resolves.toMatchObject({ id: created.id });

      const updated = await prisma.user.findUniqueOrThrow({ where: { id: created.id } });
      expect(updated.passwordHash).toBeTruthy();
      expect(await compare('NewPassword@123', updated.passwordHash!)).toBe(true);
      // Google sign-in must keep working: oauthSub and provider are untouched.
      expect(updated.oauthSub).toBe(sub);
      expect(updated.authProvider).toBe('google');
    });
  });
});
