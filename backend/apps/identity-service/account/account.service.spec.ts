import { describe, expect, it, jest } from '@jest/globals';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  HttpException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';

import { OtpService } from '../otp/otp.service';
import { AccountService, maskEmail, maskPhone, normalisePhone } from './account.service';

/** The few Redis commands the service and OtpService use, held in memory. */
class FakeRedis {
  private store = new Map<string, string>();
  /** Forgets everything (the resend wait between two cases in one test). */
  async flush() {
    this.store.clear();
  }
  async get(key: string) {
    return this.store.get(key) ?? null;
  }
  async set(key: string, value: string) {
    this.store.set(key, value);
    return 'OK';
  }
  async del(key: string) {
    return this.store.delete(key) ? 1 : 0;
  }
  async incr(key: string) {
    const next = Number(this.store.get(key) ?? 0) + 1;
    this.store.set(key, String(next));
    return next;
  }
  async expire() {
    return 1;
  }
  async ttl(key: string) {
    return this.store.has(key) ? 30 : -2;
  }
  clearCooldowns() {
    for (const key of this.store.keys()) if (key.startsWith('otp:cooldown:')) this.store.delete(key);
  }
}

interface FakeUser {
  id: string;
  firstName: string;
  lastName: string | null;
  fullName: string;
  email: string;
  phone: string | null;
  emailVerified: boolean;
  phoneVerified: boolean;
  passwordHash: string | null;
  accountType?: string;
}

interface FakeMembership {
  userId: string;
  role: string;
  status: string;
  orgId?: string;
  institutionId?: string;
}

interface FakeDomainRow {
  id: string;
  domain: string | null;
  verified: boolean;
  deletedAt?: Date | null;
}

/** One row the typeahead query's `select` returns. */
interface SuggestRow {
  id: string;
  username: string;
  fullName: string;
  avatarUrl: string | null;
  institution: { name: string } | null;
}

const PASSWORD = 'Current@12345';
const ctx = { sessionId: 's1', ipAddress: '127.0.0.1', userAgent: 'jest' };

function setup(overrides: Partial<FakeUser> = {}) {
  const users: FakeUser[] = [
    {
      id: 'u1',
      firstName: 'Asha',
      lastName: 'Rao',
      fullName: 'Asha Rao',
      email: 'asha@example.in',
      phone: '+919876543210',
      emailVerified: true,
      phoneVerified: false,
      passwordHash: bcrypt.hashSync(PASSWORD, 4),
      ...overrides,
    },
    {
      id: 'u2',
      firstName: 'Ravi',
      lastName: null,
      fullName: 'Ravi',
      email: 'ravi@example.in',
      phone: '+919000000001',
      emailVerified: true,
      phoneVerified: true,
      passwordHash: null,
    },
  ];

  // The work-domain gate (an org/institution admin may only move their
  // email within the verified domain). Empty by default: individuals are
  // unaffected unless a case adds a membership and its row.
  const memberships: FakeMembership[] = [];
  const orgs: FakeDomainRow[] = [];
  const institutions: FakeDomainRow[] = [];

  const prisma = {
    user: {
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => users.find((u) => u.id === where.id) ?? null),
      findFirst: jest.fn(
        async ({ where }: { where: { email?: string | { equals: string }; phone?: string; NOT?: { id: string } } }) => {
          const email = typeof where.email === 'string' ? where.email : where.email?.equals;
          return (
            users.find(
              (u) =>
                (email !== undefined ? u.email.toLowerCase() === email.toLowerCase() : u.phone === where.phone) &&
                u.id !== where.NOT?.id,
            ) ?? null
          );
        },
      ),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Partial<FakeUser> }) => {
        const user = users.find((u) => u.id === where.id)!;
        Object.assign(user, data);
        return user;
      }),
      findMany: jest.fn((_args?: unknown): Promise<SuggestRow[]> => Promise.resolve([])),
    },
    // Settings -> Emails rows: none proved by anyone in these cases.
    userEmail: {
      findFirst: jest.fn(async (_args?: unknown) => null),
      deleteMany: jest.fn(async (_args?: unknown) => ({ count: 0 })),
    },
    orgMember: {
      findFirst: jest.fn(
        async ({ where }: { where: { userId: string; status: string; role: string } }) =>
          memberships.find((m) => m.userId === where.userId && m.role === where.role && m.status === where.status && m.orgId) ?? null,
      ),
    },
    institutionMember: {
      findFirst: jest.fn(
        async ({ where }: { where: { userId: string; status: string; role: string } }) =>
          memberships.find((m) => m.userId === where.userId && m.role === where.role && m.status === where.status && m.institutionId) ?? null,
      ),
    },
    organization: {
      findFirst: jest.fn(
        async ({ where }: { where: { id: string; deletedAt: null } }) =>
          orgs.find((o) => o.id === where.id && !o.deletedAt) ?? null,
      ),
    },
    institution: {
      findFirst: jest.fn(
        async ({ where }: { where: { id: string; deletedAt: null } }) =>
          institutions.find((i) => i.id === where.id && !i.deletedAt) ?? null,
      ),
    },
  };

  const sent: { channel: 'email' | 'sms'; to: string; code: string }[] = [];
  const provider = {
    name: 'fake',
    sendEmail: jest.fn(async (to: string, code: string) => void sent.push({ channel: 'email', to, code })),
    sendSms: jest.fn(async (to: string, code: string) => void sent.push({ channel: 'sms', to, code })),
  };

  const redis = new FakeRedis();
  const otp = new OtpService(redis as never, provider);
  const sessions = {
    listSessionIds: jest.fn(async () => ['s1', 's2', 's3']),
    revoke: jest.fn(async (_userId: string, _sessionId: string, _reason?: string): Promise<void> => undefined),
  };
  const trustedDevices = { revokeAll: jest.fn(async (_userId: string): Promise<number> => 0) };
  const audit = { logAction: jest.fn(async (_input: unknown): Promise<void> => undefined) };

  const notifications = { write: jest.fn(async (_input: Record<string, unknown>) => ({})), eventIdFor: (...parts: string[]) => parts.join('|') };
  const service = new AccountService(prisma as never, otp, sessions as never, trustedDevices as never, audit as never, redis as never, notifications as never);
  return { service, users, prisma, sent, redis, sessions, trustedDevices, audit, notifications, memberships, orgs, institutions };
}

describe('AccountService', () => {
  describe('changePassword', () => {
    it('raises an Account & Security notification (always in the centre, always emailed)', async () => {
      const { service, notifications } = setup();
      await service.changePassword('u1', { currentPassword: PASSWORD, newPassword: 'Brand@New12345' }, ctx);
      await new Promise((resolve) => setImmediate(resolve));
      expect(notifications.write).toHaveBeenCalledWith(expect.objectContaining({ userId: 'u1', type: 'security_alert', title: 'Your password was changed' }));
    });

    it('raises no alert when the password was not changed', async () => {
      const { service, notifications } = setup();
      await expect(service.changePassword('u1', { currentPassword: 'Wrong@12345', newPassword: 'Brand@New12345' }, ctx)).rejects.toThrow();
      expect(notifications.write).not.toHaveBeenCalled();
    });

    it('changes it, keeps this session and signs the others out', async () => {
      const { service, users, sessions, trustedDevices, audit } = setup();

      await service.changePassword('u1', { currentPassword: PASSWORD, newPassword: 'Brand@New12345' }, ctx);

      expect(await bcrypt.compare('Brand@New12345', users[0].passwordHash!)).toBe(true);
      expect(sessions.revoke).toHaveBeenCalledTimes(2);
      expect(sessions.revoke).toHaveBeenCalledWith('u1', 's2', 'signed_out');
      expect(sessions.revoke).toHaveBeenCalledWith('u1', 's3', 'signed_out');
      expect(sessions.revoke).not.toHaveBeenCalledWith('u1', 's1', 'signed_out');
      expect(audit.logAction).toHaveBeenCalledWith(expect.objectContaining({ action: 'password_change', actorId: 'u1' }));
      // Every remembered device must pass the emailed code again.
      expect(trustedDevices.revokeAll).toHaveBeenCalledWith('u1');
    });

    it('refuses a wrong current password and leaves the hash alone', async () => {
      const { service, users } = setup();
      const before = users[0].passwordHash;

      await expect(
        service.changePassword('u1', { currentPassword: 'Wrong@12345', newPassword: 'Brand@New12345' }, ctx),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(users[0].passwordHash).toBe(before);
    });

    it('pauses after five wrong passwords, even for the right one', async () => {
      const { service } = setup();
      for (let i = 0; i < 5; i += 1) {
        await expect(
          service.changePassword('u1', { currentPassword: 'Wrong@12345', newPassword: 'Brand@New12345' }, ctx),
        ).rejects.toBeInstanceOf(ForbiddenException);
      }
      const attempt = service.changePassword('u1', { currentPassword: PASSWORD, newPassword: 'Brand@New12345' }, ctx);
      await expect(attempt).rejects.toBeInstanceOf(HttpException);
      await expect(attempt).rejects.toMatchObject({ status: 429 });
    });

    it('refuses the same password again', async () => {
      const { service } = setup();
      await expect(
        service.changePassword('u1', { currentPassword: PASSWORD, newPassword: PASSWORD }, ctx),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('explains that a Google-only account has no password to change', async () => {
      const { service } = setup({ passwordHash: null });
      await expect(
        service.changePassword('u1', { currentPassword: 'x', newPassword: 'Brand@New12345' }, ctx),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('verifying the current mobile number', () => {
    it('sends a code by SMS to the saved number and marks it verified when entered', async () => {
      const { service, users, sent, audit } = setup();

      const reply = await service.sendContactCode('u1', { channel: 'phone' }, ctx);
      expect(reply).toMatchObject({ mode: 'verify', sentTo: '+91 ••••••3210' });
      expect(sent).toEqual([{ channel: 'sms', to: '+919876543210', code: expect.stringMatching(/^\d{6}$/) }]);

      const done = await service.verifyContact('u1', { channel: 'phone', otp: sent[0].code }, ctx);
      expect(done).toMatchObject({ phoneVerified: true, phone: '+919876543210' });
      expect(users[0].phoneVerified).toBe(true);
      expect(audit.logAction).toHaveBeenCalledWith(expect.objectContaining({ action: 'contact_verify' }));
    });

    it('does not verify on a wrong code', async () => {
      const { service, users } = setup();
      await service.sendContactCode('u1', { channel: 'phone' }, ctx);

      await expect(service.verifyContact('u1', { channel: 'phone', otp: '000000' }, ctx)).rejects.toMatchObject({
        status: 401,
      });
      expect(users[0].phoneVerified).toBe(false);
    });

    it('says so when it is already verified', async () => {
      const { service } = setup({ phoneVerified: true });
      await expect(service.sendContactCode('u1', { channel: 'phone' }, ctx)).rejects.toBeInstanceOf(ConflictException);
    });

    it('asks for a number first when there is none', async () => {
      const { service } = setup({ phone: null });
      await expect(service.sendContactCode('u1', { channel: 'phone' }, ctx)).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('changing the email', () => {
    it('needs the password, sends the code to the NEW address, and changes only once it is entered', async () => {
      const { service, users, sent } = setup();

      await expect(
        service.sendContactCode('u1', { channel: 'email', value: 'new@example.in' }, ctx),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.sendContactCode('u1', { channel: 'email', value: 'new@example.in', password: 'Wrong@12345' }, ctx),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(sent).toHaveLength(0);

      const reply = await service.sendContactCode(
        'u1',
        { channel: 'email', value: ' New@Example.in ', password: PASSWORD },
        ctx,
      );
      expect(reply).toMatchObject({ mode: 'change', sentTo: 'n***@example.in' });
      expect(sent).toEqual([{ channel: 'email', to: 'new@example.in', code: expect.any(String) }]);
      expect(users[0].email).toBe('asha@example.in'); // nothing changes yet

      const done = await service.verifyContact('u1', { channel: 'email', otp: sent[0].code }, ctx);
      expect(done).toMatchObject({ email: 'new@example.in', emailVerified: true });
      expect(users[0].email).toBe('new@example.in');
    });

    it('refuses an email another account already uses', async () => {
      const { service, sent } = setup();
      await expect(
        service.sendContactCode('u1', { channel: 'email', value: 'ravi@example.in', password: PASSWORD }, ctx),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(sent).toHaveLength(0);
    });

    it('refuses an invalid address and the one already on the account', async () => {
      const { service } = setup();
      await expect(
        service.sendContactCode('u1', { channel: 'email', value: 'not-an-email', password: PASSWORD }, ctx),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.sendContactCode('u1', { channel: 'email', value: 'asha@example.in', password: PASSWORD }, ctx),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('is not allowed for an account that signs in with Google', async () => {
      const { service } = setup({ passwordHash: null });
      await expect(
        service.sendContactCode('u1', { channel: 'email', value: 'new@example.in' }, ctx),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('open sign-up: no work-domain rule on the sign-in email', () => {
    it('lets an organisation admin move to any free address, even a free-mail one', async () => {
      const s = setup({ accountType: 'organization', email: 'priya@acme.test' });
      s.memberships.push({ userId: 'u1', role: 'admin', status: 'active', orgId: 'org-1' });
      s.orgs.push({ id: 'org-1', domain: 'acme.test', verified: true });

      for (const value of ['priya@gmail.com', 'hr@partner.test']) {
        await s.redis.flush();
        const reply = await s.service.sendContactCode('u1', { channel: 'email', value, password: PASSWORD }, ctx);
        expect(reply).toMatchObject({ mode: 'change' });
      }
      expect(s.sent.map((m) => m.to)).toEqual(['priya@gmail.com', 'hr@partner.test']);
    });

    it('lets an institution admin move off its domain too', async () => {
      const s = setup({ accountType: 'institution', email: 'dean@college.edu.in' });
      s.memberships.push({ userId: 'u1', role: 'admin', status: 'active', institutionId: 'inst-1' });
      s.institutions.push({ id: 'inst-1', domain: 'college.edu.in', verified: true });

      await s.service.sendContactCode('u1', { channel: 'email', value: 'dean@gmail.com', password: PASSWORD }, ctx);
      expect(s.sent).toHaveLength(1);
    });

    it('removes the replaced address from the email list once the new one is verified', async () => {
      const s = setup();
      await s.service.sendContactCode('u1', { channel: 'email', value: 'new@example.in', password: PASSWORD }, ctx);
      await s.service.verifyContact('u1', { channel: 'email', otp: s.sent[0].code }, ctx);
      expect(s.prisma.userEmail.deleteMany).toHaveBeenCalledWith({
        where: { userId: 'u1', email: 'asha@example.in', isPrimary: false },
      });
    });

    it('still refuses an address another account uses, in any case', async () => {
      const s = setup();
      await expect(
        s.service.sendContactCode('u1', { channel: 'email', value: 'RAVI@example.in', password: PASSWORD }, ctx),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('changing the mobile number', () => {
    it('accepts any common way of typing it, and verifies the new number', async () => {
      const { service, users, sent } = setup({ phoneVerified: true });

      await service.sendContactCode('u1', { channel: 'phone', value: '+91 98765 11111', password: PASSWORD }, ctx);
      expect(sent[0]).toMatchObject({ channel: 'sms', to: '+919876511111' });

      await service.verifyContact('u1', { channel: 'phone', otp: sent[0].code }, ctx);
      expect(users[0]).toMatchObject({ phone: '+919876511111', phoneVerified: true });
    });

    it('rejects something that is not a mobile number', async () => {
      const { service } = setup();
      await expect(
        service.sendContactCode('u1', { channel: 'phone', value: '12345', password: PASSWORD }, ctx),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('refuses a number another account already uses', async () => {
      const { service } = setup();
      await expect(
        service.sendContactCode('u1', { channel: 'phone', value: '9000000001', password: PASSWORD }, ctx),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('verifyContact without a request', () => {
    it('answers 410 when no code was asked for, or it has expired', async () => {
      const { service } = setup();
      await expect(service.verifyContact('u1', { channel: 'email', otp: '123456' }, ctx)).rejects.toBeInstanceOf(
        GoneException,
      );
    });
  });

  describe('updateName', () => {
    it('saves the first and last name and the full name together', async () => {
      const { service, users, audit } = setup();
      const result = await service.updateName('u1', { firstName: 'Asha', lastName: 'Rao Iyer' }, ctx);

      expect(result).toMatchObject({ fullName: 'Asha Rao Iyer' });
      expect(users[0]).toMatchObject({ firstName: 'Asha', lastName: 'Rao Iyer', fullName: 'Asha Rao Iyer' });
      expect(audit.logAction).toHaveBeenCalledWith(expect.objectContaining({ action: 'name_change' }));
    });

    it('allows a single-word name', async () => {
      const { service, users } = setup();
      await service.updateName('u1', { firstName: 'Asha' }, ctx);
      expect(users[0]).toMatchObject({ fullName: 'Asha', lastName: null });
    });
  });

  describe('suggest (the team-member typeahead)', () => {
    const rows: SuggestRow[] = [
      { id: 'a1', username: 'asha', fullName: 'Asha Rao', avatarUrl: null, institution: { name: 'IIT Madras' } },
      { id: 'r1', username: 'rohan.s', fullName: 'Rohan Sharma', avatarUrl: 'https://cdn.example/rohan.png', institution: null },
    ];
    const whole = (q: string) => [
      { fullName: { contains: q, mode: 'insensitive' } },
      { username: { contains: q, mode: 'insensitive' } },
    ];
    const word = (w: string) => ({
      OR: [
        { fullName: { contains: w, mode: 'insensitive' } },
        { username: { contains: w, mode: 'insensitive' } },
      ],
    });

    it('finds active public members by name or handle and returns only taggable details', async () => {
      const { service, prisma } = setup();
      prisma.user.findMany.mockResolvedValue(rows);

      const result = await service.suggest('u1', 'ASHA');

      expect(result.results).toEqual([
        { id: 'a1', username: 'asha', fullName: 'Asha Rao', avatarUrl: null, affiliation: 'IIT Madras' },
        { id: 'r1', username: 'rohan.s', fullName: 'Rohan Sharma', avatarUrl: 'https://cdn.example/rohan.png', affiliation: null },
      ]);
      expect(prisma.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            deletedAt: null,
            accountState: 'active',
            visibility: 'public',
            id: { not: 'u1' },
            OR: [...whole('ASHA'), { AND: [word('ASHA')] }],
          }),
          orderBy: { fullName: 'asc' },
          take: 8,
          select: { id: true, username: true, fullName: true, avatarUrl: true, institution: { select: { name: true } } },
        }),
      );
    });

    it('matches initials and punctuation word by word: "M.Prathyumna" finds "M.Prathyumna Mari" and "Prathyumna M"', async () => {
      const { service, prisma } = setup();
      prisma.user.findMany.mockResolvedValue([]);

      await service.suggest('u1', 'M.Prathyumna');
      await service.suggest('u1', 'Prathyumna  M.');

      // Single letters are initials: only the real words must all appear.
      for (const call of prisma.user.findMany.mock.calls) {
        const where = (call[0] as { where: { OR: unknown[] } }).where;
        expect(where.OR[2]).toEqual({ AND: [word('Prathyumna')] });
      }
    });

    it('asks nothing for a blank or one-character query', async () => {
      const { service, prisma } = setup();

      await expect(service.suggest('u1', ' a ')).resolves.toEqual({ results: [] });
      await expect(service.suggest('u1', '')).resolves.toEqual({ results: [] });
      expect(prisma.user.findMany).not.toHaveBeenCalled();
    });

    it('trims the query before searching', async () => {
      const { service, prisma } = setup();
      prisma.user.findMany.mockResolvedValue([]);

      await service.suggest('u1', '  rohan  ');

      expect(prisma.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            OR: [...whole('rohan'), { AND: [word('rohan')] }],
          }),
        }),
      );
    });
  });
});

describe('contact helpers', () => {
  it('normalises Indian mobile numbers', () => {
    expect(normalisePhone('9876543210')).toBe('+919876543210');
    expect(normalisePhone('+91 98765 43210')).toBe('+919876543210');
    expect(normalisePhone('919876543210')).toBe('+919876543210');
    expect(normalisePhone('5876543210')).toBeNull();
    expect(normalisePhone('98765')).toBeNull();
  });

  it('masks what is shown back', () => {
    expect(maskEmail('asha@example.in')).toBe('a***@example.in');
    expect(maskPhone('+919876543210')).toBe('+91 ••••••3210');
  });
});
