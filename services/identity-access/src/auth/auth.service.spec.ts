import { jest } from '@jest/globals';
import { Test, TestingModule } from '@nestjs/testing';

import { REDIS_CLIENT } from '../redis/redis.constants';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  let service: AuthService;

  const mockRedis = {
    incr: jest.fn<() => Promise<number>>(),
    expire: jest.fn<() => Promise<number>>(),
    ttl: jest.fn<() => Promise<number>>(),
    get: jest.fn<() => Promise<string | null>>(),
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
});
