import { describe, expect, it, jest, beforeEach } from '@jest/globals';

import { Prisma } from '../../../../libs/database/generated/prisma/client';
import type { OrgRegisterDto } from '../dto/org-register.dto';
import type { RegisterDto } from '../dto/register.dto';
import { OrgRegistrationService } from './org-registration.service';
import { REGISTRATION_MESSAGES } from './registration.constants';
import { RegistrationService } from './registration.service';

/**
 * The error and race paths of both sign-up services, with Prisma, the audit
 * trail and the OTP sender replaced by mocks. The HTTP specs prove the happy
 * paths against Postgres; these prove what happens when two sign-ups collide
 * or a sender fails, which a real database can only reach by luck.
 */

type Fn = (...args: unknown[]) => Promise<unknown>;

const uniqueViolation = (field: string) =>
  new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: 'test',
    meta: { target: [field] },
  });

const makeMocks = () => {
  const tx = {
    user: { updateMany: jest.fn<Fn>() },
    orgMember: { findFirst: jest.fn<Fn>() },
    organization: { updateMany: jest.fn<Fn>() },
    institutionMember: { findFirst: jest.fn<Fn>() },
    institution: { updateMany: jest.fn<Fn>() },
  };
  const prisma = {
    $transaction: jest.fn<Fn>(),
    user: { findUnique: jest.fn<Fn>() },
    organization: { findFirst: jest.fn<Fn>() },
    institution: { findFirst: jest.fn<Fn>() },
    orgMember: { findFirst: jest.fn<Fn>() },
    institutionMember: { findFirst: jest.fn<Fn>() },
    // Settings -> Emails rows: an address proved as someone's secondary email.
    userEmail: { findFirst: jest.fn<Fn>().mockResolvedValue(null) },
  };
  const audit = { logAction: jest.fn<Fn>() };
  const otp = { issue: jest.fn<Fn>() };
  // The free-mail list: gmail.com is free, everything else is a work domain.
  const domains = { isWorkDomain: jest.fn(async (domain: string) => domain !== 'gmail.com') };
  return { tx, prisma, audit, otp, domains };
};

describe('OrgRegistrationService error paths (M2-4-06)', () => {
  const dto = {
    organisationName: 'Acme Labs',
    organisationType: 'startup',
    contactPersonName: 'Asha Rao',
    designation: 'Founder',
    email: 'asha@acme-error-paths.in',
    mobile: '9876543210',
    password: 'Password@123',
    acceptTerms: true,
  } as OrgRegisterDto;

  let m: ReturnType<typeof makeMocks>;
  let service: OrgRegistrationService;

  beforeEach(() => {
    m = makeMocks();
    m.prisma.organization.findFirst.mockResolvedValue(null);
    m.prisma.institution.findFirst.mockResolvedValue(null);
    m.otp.issue.mockResolvedValue(undefined);
    service = new OrgRegistrationService(m.prisma as never, m.audit as never, m.otp as never, m.domains as never);
  });

  it.each(['college', 'research_institute'])(
    'stores a %s as an institution with its own admin link, not as an organisation',
    async (organisationType) => {
      const created = {
        user: { findFirst: jest.fn<Fn>().mockResolvedValue(null), create: jest.fn<Fn>() },
        institution: {
          create: jest.fn<Fn>().mockResolvedValue({ institutionId: 'i-1' }),
          findFirst: jest.fn<Fn>().mockResolvedValue(null),
          findUnique: jest.fn<Fn>().mockResolvedValue(null), // the slug is free
        },
        institutionMember: { create: jest.fn<Fn>() },
        organization: { create: jest.fn<Fn>(), findFirst: jest.fn<Fn>(), findUnique: jest.fn<Fn>().mockResolvedValue(null) },
        orgMember: { create: jest.fn<Fn>() },
      };
      created.user.create.mockResolvedValue({ id: 'u-1' });
      m.audit.logAction.mockResolvedValue(undefined);
      m.prisma.$transaction.mockImplementationOnce(async (fn) =>
        (fn as (tx: unknown) => Promise<unknown>)(created),
      );

      await expect(
        service.register({ ...dto, organisationType } as OrgRegisterDto),
      ).resolves.toEqual({ userId: 'u-1', orgId: 'i-1', verification: 'sent' });

      expect(created.user.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ accountType: 'institution' }) }),
      );
      expect(created.institution.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            type: organisationType,
            status: 'pending_approval',
            domain: 'acme-error-paths.in',
            contactEmail: dto.email,
          }),
        }),
      );
      expect(created.institutionMember.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ institutionId: 'i-1', userId: 'u-1', role: 'admin' }),
      });
      expect(created.organization.create).not.toHaveBeenCalled();
      expect(m.audit.logAction).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'org_register', entityType: 'institution' }),
        created,
      );
    },
  );

  it('flags an institution whose name another institution already uses', async () => {
    const created = {
      user: { findFirst: jest.fn<Fn>().mockResolvedValue(null), create: jest.fn<Fn>() },
      institution: {
        create: jest.fn<Fn>().mockResolvedValue({ institutionId: 'i-2' }),
        findFirst: jest.fn<Fn>().mockResolvedValue({ institutionId: 'i-1' }),
        findUnique: jest.fn<Fn>().mockResolvedValue(null), // the slug is free
      },
      institutionMember: { create: jest.fn<Fn>() },
    };
    created.user.create.mockResolvedValue({ id: 'u-1' });
    m.audit.logAction.mockResolvedValue(undefined);
    m.prisma.$transaction.mockImplementationOnce(async (fn) =>
      (fn as (tx: unknown) => Promise<unknown>)(created),
    );

    await service.register({ ...dto, organisationType: 'college' } as OrgRegisterDto);

    expect(m.audit.logAction).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'org_duplicate_name_flag',
        entityType: 'institution',
        newValue: expect.objectContaining({ otherOrgId: 'i-1' }),
      }),
      created,
    );
  });

  /** Runs register() against a transaction that records what it created. */
  const registerCapturing = async (email: string) => {
    const created = {
      user: { findFirst: jest.fn<Fn>().mockResolvedValue(null), create: jest.fn<Fn>().mockResolvedValue({ id: 'u-1' }) },
      organization: {
        create: jest.fn<Fn>().mockResolvedValue({ id: 'o-1' }),
        findFirst: jest.fn<Fn>().mockResolvedValue(null),
        findUnique: jest.fn<Fn>().mockResolvedValue(null),
      },
      orgMember: { create: jest.fn<Fn>() },
      institution: { findFirst: jest.fn<Fn>().mockResolvedValue(null) },
    };
    m.audit.logAction.mockResolvedValue(undefined);
    m.prisma.$transaction.mockImplementationOnce(async (fn) => (fn as (tx: unknown) => Promise<unknown>)(created));
    const result = await service.register({ ...dto, email } as OrgRegisterDto);
    return { result, created };
  };

  it('lets a free-mail address register an organisation, recording no domain', async () => {
    const { result, created } = await registerCapturing('asha@gmail.com');
    expect(result).toMatchObject({ userId: 'u-1', orgId: 'o-1' });
    expect(created.organization.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ domain: null }) }),
    );
  });

  it('records the work domain, even when another organisation already has it', async () => {
    m.prisma.organization.findFirst.mockResolvedValue({ id: 'o-0' });
    const { created } = await registerCapturing('asha@acme-error-paths.in');
    expect(created.organization.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ domain: 'acme-error-paths.in' }) }),
    );
  });

  it('refuses an address someone proved as their secondary email', async () => {
    m.prisma.userEmail.findFirst.mockResolvedValueOnce({ id: 'e-1' });
    await expect(service.register(dto)).rejects.toThrow(REGISTRATION_MESSAGES.DUPLICATE_EMAIL);
    expect(m.prisma.$transaction).not.toHaveBeenCalled();
  });

  it.each([
    ['phone', REGISTRATION_MESSAGES.DUPLICATE_MOBILE],
    ['email', REGISTRATION_MESSAGES.DUPLICATE_EMAIL],
  ])('a unique-key race on %s becomes a 409 with the right message', async (field, message) => {
    m.prisma.$transaction.mockRejectedValueOnce(uniqueViolation(field));
    await expect(service.register(dto)).rejects.toThrow(message);
  });

  it('retries the generated username when two sign-ups pick the same one', async () => {
    m.prisma.$transaction
      .mockRejectedValueOnce(uniqueViolation('username'))
      .mockRejectedValueOnce(uniqueViolation('username'))
      .mockResolvedValueOnce({ userId: 'u-1', orgId: 'o-1' });

    await expect(service.register(dto, { ipAddress: '203.0.113.7' })).resolves.toEqual({
      userId: 'u-1',
      orgId: 'o-1',
      verification: 'sent',
    });
    expect(m.prisma.$transaction).toHaveBeenCalledTimes(3);
  });

  it('gives up after three username collisions instead of looping', async () => {
    const error = uniqueViolation('username');
    m.prisma.$transaction.mockRejectedValue(error);
    await expect(service.register(dto)).rejects.toBe(error);
    expect(m.prisma.$transaction).toHaveBeenCalledTimes(3);
  });

  it('rethrows an error that is not a recognised unique-key conflict', async () => {
    const boom = new Error('connection lost');
    m.prisma.$transaction.mockRejectedValueOnce(boom);
    await expect(service.register(dto)).rejects.toBe(boom);

    const other = new Prisma.PrismaClientKnownRequestError('FK failed', {
      code: 'P2003',
      clientVersion: 'test',
    });
    m.prisma.$transaction.mockRejectedValueOnce(other);
    await expect(service.register(dto)).rejects.toBe(other);
  });

  it('still succeeds when the verification code could not be sent, and says so', async () => {
    m.prisma.$transaction.mockResolvedValueOnce({ userId: 'u-1', orgId: 'o-1' });
    m.otp.issue.mockRejectedValueOnce(new Error('CPaaS down'));

    await expect(service.register(dto)).resolves.toMatchObject({ verification: 'failed' });
  });

  describe('loginKind', () => {
    it('is "other" for a missing or non-organisation account', async () => {
      m.prisma.user.findUnique.mockResolvedValueOnce(null);
      await expect(service.loginKind('u-1')).resolves.toBe('other');
      m.prisma.user.findUnique.mockResolvedValueOnce({ accountType: 'individual' });
      await expect(service.loginKind('u-1')).resolves.toBe('other');
    });

    it('is "not-approved" for an organisation admin whose organisation is not approved', async () => {
      m.prisma.user.findUnique.mockResolvedValueOnce({ accountType: 'organization' });
      m.prisma.orgMember.findFirst.mockResolvedValueOnce(null);
      await expect(service.loginKind('u-1')).resolves.toBe('not-approved');
    });

    it('is "organization" for an admin of an approved organisation', async () => {
      m.prisma.user.findUnique.mockResolvedValueOnce({ accountType: 'organization' });
      m.prisma.orgMember.findFirst.mockResolvedValueOnce({ id: 'm-1' });
      await expect(service.loginKind('u-1')).resolves.toBe('organization');
    });

    it('is "institution" for an admin of an approved institution', async () => {
      m.prisma.user.findUnique.mockResolvedValueOnce({ accountType: 'institution' });
      m.prisma.institutionMember.findFirst.mockResolvedValueOnce({ id: 'm-1' });
      await expect(service.loginKind('u-1')).resolves.toBe('institution');
    });

    it('is "not-approved" for an institution admin whose institution is not approved', async () => {
      m.prisma.user.findUnique.mockResolvedValueOnce({ accountType: 'institution' });
      m.prisma.institutionMember.findFirst.mockResolvedValueOnce(null);
      await expect(service.loginKind('u-1')).resolves.toBe('not-approved');
    });
  });
});

describe('RegistrationService error and verification paths', () => {
  const dto = {
    firstName: 'Asha',
    email: 'asha@example-error-paths.test',
    mobile: '9876543210',
    password: 'Password@123',
    acceptTerms: true,
  } as RegisterDto;

  let m: ReturnType<typeof makeMocks>;
  let service: RegistrationService;

  beforeEach(() => {
    m = makeMocks();
    m.otp.issue.mockResolvedValue(undefined);
    m.audit.logAction.mockResolvedValue(undefined);
    m.prisma.$transaction.mockImplementation(async (fn) =>
      (fn as (tx: unknown) => Promise<unknown>)(m.tx),
    );
    service = new RegistrationService(m.prisma as never, m.audit as never, m.otp as never);
  });

  describe('register', () => {
    it.each([
      ['phone', REGISTRATION_MESSAGES.DUPLICATE_MOBILE],
      ['email', REGISTRATION_MESSAGES.DUPLICATE_EMAIL],
    ])('a unique-key race on %s becomes a 409', async (field, message) => {
      m.prisma.$transaction.mockReset();
      m.prisma.$transaction.mockRejectedValueOnce(uniqueViolation(field));
      await expect(service.register(dto)).rejects.toThrow(message);
    });

    it('retries the username, gives up after three, and rethrows unknown errors', async () => {
      m.prisma.$transaction.mockReset();
      m.prisma.$transaction
        .mockRejectedValueOnce(uniqueViolation('username'))
        .mockResolvedValueOnce('u-1');
      await expect(service.register(dto, { userAgent: 'jest' })).resolves.toEqual({
        userId: 'u-1',
        verification: 'sent',
      });

      const error = uniqueViolation('username');
      m.prisma.$transaction.mockReset();
      m.prisma.$transaction.mockRejectedValue(error);
      await expect(service.register(dto)).rejects.toBe(error);

      const boom = new Error('connection lost');
      m.prisma.$transaction.mockReset();
      m.prisma.$transaction.mockRejectedValueOnce(boom);
      await expect(service.register(dto)).rejects.toBe(boom);
    });

    it('reports a failed code delivery without failing the sign-up', async () => {
      m.prisma.$transaction.mockReset();
      m.prisma.$transaction.mockResolvedValueOnce('u-1');
      m.otp.issue.mockRejectedValueOnce(new Error('CPaaS down'));
      await expect(service.register(dto)).resolves.toMatchObject({ verification: 'failed' });
    });
  });

  describe('completeEmailVerification', () => {
    const pending = (accountType: string) => ({
      id: 'u-1',
      email: 'asha@acme.in',
      accountRole: [],
      accountState: 'pending_verification',
      accountType,
    });

    it('returns null when no account uses the email', async () => {
      m.prisma.user.findUnique.mockResolvedValueOnce(null);
      await expect(service.completeEmailVerification('x@y.in')).resolves.toBeNull();
    });

    it('does nothing for an account that is already past pending_verification', async () => {
      m.prisma.user.findUnique.mockResolvedValueOnce({
        ...pending('individual'),
        accountState: 'active',
      });
      await expect(service.completeEmailVerification('asha@acme.in')).resolves.toMatchObject({
        accountState: 'active',
      });
      expect(m.prisma.$transaction).not.toHaveBeenCalled();
    });

    it('activates an individual and leaves organisations alone', async () => {
      m.prisma.user.findUnique.mockResolvedValueOnce(pending('individual'));
      m.tx.user.updateMany.mockResolvedValueOnce({ count: 1 });

      await expect(service.completeEmailVerification('asha@acme.in')).resolves.toMatchObject({
        accountState: 'active',
      });
      expect(m.tx.orgMember.findFirst).not.toHaveBeenCalled();
    });

    it('a concurrent second verify moves nothing and approves nothing', async () => {
      m.prisma.user.findUnique.mockResolvedValueOnce(pending('organization'));
      m.tx.user.updateMany.mockResolvedValueOnce({ count: 0 });

      await service.completeEmailVerification('asha@acme.in');
      expect(m.tx.orgMember.findFirst).not.toHaveBeenCalled();
      expect(m.audit.logAction).not.toHaveBeenCalled();
    });

    it('an organisation account with no admin link is activated but approves nothing', async () => {
      m.prisma.user.findUnique.mockResolvedValueOnce(pending('organization'));
      m.tx.user.updateMany.mockResolvedValueOnce({ count: 1 });
      m.tx.orgMember.findFirst.mockResolvedValueOnce(null);

      await service.completeEmailVerification('asha@acme.in');
      expect(m.tx.organization.updateMany).not.toHaveBeenCalled();
    });

    it('does not write an audit event when the organisation was already approved', async () => {
      m.prisma.user.findUnique.mockResolvedValueOnce(pending('organization'));
      m.tx.user.updateMany.mockResolvedValueOnce({ count: 1 });
      m.tx.orgMember.findFirst.mockResolvedValueOnce({ orgId: 'o-1' });
      m.tx.organization.updateMany.mockResolvedValueOnce({ count: 0 });

      await service.completeEmailVerification('asha@acme.in');
      expect(m.audit.logAction).not.toHaveBeenCalled();
    });

    it('an institution account with no admin link is activated but approves nothing', async () => {
      m.prisma.user.findUnique.mockResolvedValueOnce(pending('institution'));
      m.tx.user.updateMany.mockResolvedValueOnce({ count: 1 });
      m.tx.institutionMember.findFirst.mockResolvedValueOnce(null);

      await service.completeEmailVerification('asha@acme.in');
      expect(m.tx.institution.updateMany).not.toHaveBeenCalled();
      expect(m.tx.orgMember.findFirst).not.toHaveBeenCalled();
    });

    it('does not write an audit event when the institution was already approved', async () => {
      m.prisma.user.findUnique.mockResolvedValueOnce(pending('institution'));
      m.tx.user.updateMany.mockResolvedValueOnce({ count: 1 });
      m.tx.institutionMember.findFirst.mockResolvedValueOnce({ institutionId: 'i-1' });
      m.tx.institution.updateMany.mockResolvedValueOnce({ count: 0 });

      await service.completeEmailVerification('asha@acme.in');
      expect(m.audit.logAction).not.toHaveBeenCalled();
    });

    it('approves the institution and records org_domain_verified', async () => {
      m.prisma.user.findUnique.mockResolvedValueOnce(pending('institution'));
      m.tx.user.updateMany.mockResolvedValueOnce({ count: 1 });
      m.tx.institutionMember.findFirst.mockResolvedValueOnce({ institutionId: 'i-1' });
      m.tx.institution.updateMany.mockResolvedValueOnce({ count: 1 });

      await service.completeEmailVerification('asha@acme.in');
      expect(m.audit.logAction).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'org_domain_verified',
          entityType: 'institution',
          entityId: 'i-1',
        }),
        m.tx,
      );
    });

    it('approves the organisation and records org_domain_verified', async () => {
      m.prisma.user.findUnique.mockResolvedValueOnce(pending('organization'));
      m.tx.user.updateMany.mockResolvedValueOnce({ count: 1 });
      m.tx.orgMember.findFirst.mockResolvedValueOnce({ orgId: 'o-1' });
      m.tx.organization.updateMany.mockResolvedValueOnce({ count: 1 });

      await service.completeEmailVerification('asha@acme.in');
      expect(m.audit.logAction).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'org_domain_verified',
          entityType: 'organization',
          entityId: 'o-1',
          oldValue: { status: 'pending_approval' },
        }),
        m.tx,
      );
    });
  });
});
