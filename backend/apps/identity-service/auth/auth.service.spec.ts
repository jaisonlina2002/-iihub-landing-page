import { jest } from '@jest/globals';
import * as bcrypt from 'bcryptjs';
import { Test, TestingModule } from '@nestjs/testing';

import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { AuthService } from './auth.service';

const PASSWORD = 'Password@1!';
const PASSWORD_HASH = bcrypt.hashSync(PASSWORD, 10);

describe('AuthService', () => {
  let service: AuthService;

  const mockRedis = {
    incr: jest.fn<() => Promise<number>>(),
    expire: jest.fn<() => Promise<number>>(),
    ttl: jest.fn<() => Promise<number>>(),
    get: jest.fn<() => Promise<string | null>>(),
    del: jest.fn<() => Promise<number>>(),
  };

  const mockPrisma = {
    user: {
      findUnique: jest.fn<
        (args: { where: { email: string } }) => Promise<unknown>
      >(),
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: REDIS_CLIENT,
          useValue: mockRedis,
        },
        {
          provide: PrismaService,
          useValue: mockPrisma,
        },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('recordFailedLogin', () => {
    it('starts a 15 minute window on the first failure', async () => {
      mockRedis.incr.mockResolvedValue(1);
      mockRedis.ttl.mockResolvedValue(900);

      await expect(service.recordFailedLogin('a@b.c')).resolves.toEqual({
        locked: false,
        count: 1,
        retryAfter: 900,
      });
      expect(mockRedis.expire).toHaveBeenCalledWith('rate:failed-login:a@b.c', 900);
    });

    it('locks on the 5th failure without restarting the window', async () => {
      mockRedis.incr.mockResolvedValue(5);
      mockRedis.ttl.mockResolvedValue(0);

      await expect(service.recordFailedLogin('a@b.c')).resolves.toEqual({
        locked: true,
        count: 5,
        retryAfter: 1,
      });
      expect(mockRedis.expire).not.toHaveBeenCalled();
    });
  });

  describe('isLoginLocked', () => {
    it('is unlocked with no recorded failures', async () => {
      mockRedis.get.mockResolvedValue(null);

      await expect(service.isLoginLocked('a@b.c')).resolves.toEqual({
        locked: false,
        retryAfter: 0,
      });
      expect(mockRedis.ttl).not.toHaveBeenCalled();
    });

    it('is unlocked below the limit', async () => {
      mockRedis.get.mockResolvedValue('4');
      mockRedis.ttl.mockResolvedValue(300);

      await expect(service.isLoginLocked('a@b.c')).resolves.toEqual({
        locked: false,
        retryAfter: 300,
      });
    });

    it('is locked at the limit', async () => {
      mockRedis.get.mockResolvedValue('5');
      mockRedis.ttl.mockResolvedValue(300);

      await expect(service.isLoginLocked('a@b.c')).resolves.toEqual({
        locked: true,
        retryAfter: 300,
      });
    });
  });

  describe('validateCredentials', () => {
    const activeUser = {
      id: 'u-1',
      email: 'user@iihub.test',
      firstName: 'User',
      accountRole: ['student'],
      accountState: 'active',
      passwordHash: PASSWORD_HASH,
    };

    it('returns the user with the OTP greeting name for the right password (TC_AUTH_006)', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(activeUser);

      await expect(
        service.validateCredentials('user@iihub.test', PASSWORD),
      ).resolves.toEqual({
        userId: 'u-1',
        email: 'user@iihub.test',
        accountRole: ['student'],
        firstName: 'User',
      });
      expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: 'user@iihub.test' },
      });
    });

    it('returns null for a wrong password', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(activeUser);

      await expect(
        service.validateCredentials('user@iihub.test', 'nope'),
      ).resolves.toBeNull();
    });

    it('returns null for an unknown email (same result as a wrong password)', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.validateCredentials('ghost@iihub.test', PASSWORD),
      ).resolves.toBeNull();
    });

    it('returns null for an OAuth-only account with no password hash', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        ...activeUser,
        passwordHash: null,
      });

      await expect(
        service.validateCredentials('user@iihub.test', PASSWORD),
      ).resolves.toBeNull();
    });

    it('returns null while the account is not active yet (TC_AUTH_004)', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        ...activeUser,
        accountState: 'pending_approval',
      });

      await expect(
        service.validateCredentials('user@iihub.test', PASSWORD),
      ).resolves.toBeNull();
    });
  });

  describe('clearFailedLogin', () => {
    it('deletes the failure window for the identifier', async () => {
      mockRedis.del.mockResolvedValue(1);

      await service.clearFailedLogin('a@b.c');

      expect(mockRedis.del).toHaveBeenCalledWith('rate:failed-login:a@b.c');
    });
  });
});
