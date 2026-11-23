import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { OrgAuthController } from './org-auth.controller';
import { RbacService } from './rbac/rbac.service';
import { parseCookies, serializeCookie } from './session/cookie.util';

type Fn = (...args: unknown[]) => Promise<unknown>;

describe('RbacService lookups', () => {
  const make = () => {
    const prisma = {
      user: { findUnique: jest.fn<Fn>() },
      orgMember: { findFirst: jest.fn<Fn>() },
      institutionMember: { findFirst: jest.fn<Fn>() },
    };
    return { prisma, service: new RbacService(prisma as never) };
  };

  it('has no account context for an unknown or soft-deleted user', async () => {
    const { prisma, service } = make();
    prisma.user.findUnique.mockResolvedValueOnce(null);
    await expect(service.loadAccount('u-1')).resolves.toBeNull();
    prisma.user.findUnique.mockResolvedValueOnce({ deletedAt: new Date() });
    await expect(service.loadAccount('u-1')).resolves.toBeNull();
  });

  it('reads the account type and state fresh from the user row', async () => {
    const { prisma, service } = make();
    prisma.user.findUnique.mockResolvedValueOnce({
      accountType: 'organization',
      accountState: 'active',
      deletedAt: null,
    });
    await expect(service.loadAccount('u-1')).resolves.toEqual({
      accountType: 'organization',
      accountState: 'active',
    });
  });

  it('returns the organisation / institution a user administrates, or null', async () => {
    const { prisma, service } = make();
    prisma.orgMember.findFirst.mockResolvedValueOnce({ orgId: 'o-1' });
    await expect(service.findActiveOrgAdmin('u-1')).resolves.toEqual({ orgId: 'o-1' });
    prisma.orgMember.findFirst.mockResolvedValueOnce(null);
    await expect(service.findActiveOrgAdmin('u-1')).resolves.toBeNull();

    prisma.institutionMember.findFirst.mockResolvedValueOnce({ institutionId: 'i-1' });
    await expect(service.findActiveInstitutionAdmin('u-1')).resolves.toEqual({
      institutionId: 'i-1',
    });
    prisma.institutionMember.findFirst.mockResolvedValueOnce(null);
    await expect(service.findActiveInstitutionAdmin('u-1')).resolves.toBeNull();
  });

  it('returns any active membership, without asking for the admin role', async () => {
    const { prisma, service } = make();
    prisma.orgMember.findFirst.mockResolvedValueOnce({ orgId: 'o-9' });
    await expect(service.findActiveOrgMembership('u-1')).resolves.toEqual({ orgId: 'o-9' });
    expect(prisma.orgMember.findFirst).toHaveBeenCalledWith({
      where: { userId: 'u-1', status: 'active' },
      select: { orgId: true },
    });

    prisma.institutionMember.findFirst.mockResolvedValueOnce({ institutionId: 'i-9' });
    await expect(service.findActiveInstitutionMembership('u-1')).resolves.toEqual({
      institutionId: 'i-9',
    });
    expect(prisma.institutionMember.findFirst).toHaveBeenCalledWith({
      where: { userId: 'u-1', status: 'active' },
      select: { institutionId: true },
    });

    prisma.orgMember.findFirst.mockResolvedValueOnce(null);
    await expect(service.findActiveOrgMembership('u-1')).resolves.toBeNull();
  });
});

describe('cookie utilities', () => {
  const original = process.env.NODE_ENV;
  afterEach(() => {
    process.env.NODE_ENV = original;
  });

  it('skips pairs that have no name or no "="', () => {
    expect(parseCookies(' =orphan; =; novalue; a=1; ;b = 2')).toEqual({ a: '1', b: '2' });
  });

  it('marks cookies Secure only in production', () => {
    process.env.NODE_ENV = 'production';
    expect(serializeCookie('i2hub_at', 'abc', { maxAgeSeconds: 60 })).toContain('Secure');
    process.env.NODE_ENV = 'development';
    expect(serializeCookie('i2hub_at', 'abc', { maxAgeSeconds: 60 })).not.toContain('Secure');
  });
});

describe('OrgAuthController.register', () => {
  const request = { ip: '203.0.113.7', headers: { 'user-agent': 'jest' } } as never;
  const dto = {} as never;
  const make = (verification: 'sent' | 'failed') => {
    const orgRegistration = {
      register: jest.fn<Fn>().mockResolvedValue({ userId: 'u-1', orgId: 'o-1', verification }),
    };
    const controller = new OrgAuthController(
      orgRegistration as never,
      {} as never,
      {} as never,
      {} as never,
      // M2-6-16B: the eviction notifier.
      {} as never,
      {} as never,
    );
    return { controller, orgRegistration };
  };

  it('passes the caller IP and user agent through and confirms the code was sent', async () => {
    const { controller, orgRegistration } = make('sent');
    await expect(controller.register(dto, request)).resolves.toEqual({
      message: 'Verification code sent',
      verification: 'sent',
    });
    expect(orgRegistration.register).toHaveBeenCalledWith(dto, {
      ipAddress: '203.0.113.7',
      userAgent: 'jest',
    });
  });

  it('still succeeds when the code could not be sent, and says to use Resend', async () => {
    const { controller } = make('failed');
    await expect(controller.register(dto, request)).resolves.toEqual({
      message:
        'Account created, but the verification code could not be sent. Please use Resend.',
      verification: 'failed',
    });
  });
});
