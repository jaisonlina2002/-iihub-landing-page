import { jest } from '@jest/globals';
import { Test, TestingModule } from '@nestjs/testing';

import { REDIS_CLIENT } from '../redis/redis.constants';
import { RateLimitService } from './rate-limit.service';

/**
 * The property these tests protect: a limit is counted against the thing it is
 * about. A campus (one IP, hundreds of people) must never share one budget,
 * and an account must never get more attempts because the attacker changed
 * network.
 */
describe('RateLimitService', () => {
  let service: RateLimitService;

  const mockRedis = {
    incr: jest.fn() as jest.MockedFunction<(key: string) => Promise<number>>,
    expire: jest.fn() as jest.MockedFunction<() => Promise<number>>,
    ttl: jest.fn() as jest.MockedFunction<() => Promise<number>>,
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RateLimitService,
        {
          provide: REDIS_CLIENT,
          useValue: mockRedis,
        },
      ],
    }).compile();

    service = module.get<RateLimitService>(RateLimitService);
  });

  const allowFirstAttempt = () => {
    mockRedis.incr.mockResolvedValue(1);
    mockRedis.ttl.mockResolvedValue(60);
  };

  it('TC_NOTIF_010: allows 3 connection requests per user per minute, then 429 with Retry-After on the 4th', async () => {
    const counts = new Map<string, number>();
    mockRedis.incr.mockImplementation(async (key: string) => {
      const next = (counts.get(key) ?? 0) + 1;
      counts.set(key, next);
      return next;
    });
    mockRedis.ttl.mockResolvedValue(42);

    await expect(service.checkConnectionRequest('user-1', '9.9.9.9')).resolves.toMatchObject({ allowed: true });
    await expect(service.checkConnectionRequest('user-1', '9.9.9.9')).resolves.toMatchObject({ allowed: true });
    await expect(service.checkConnectionRequest('user-1', '9.9.9.9')).resolves.toMatchObject({ allowed: true });
    const blocked = await service.checkConnectionRequest('user-1', '9.9.9.9');
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfter).toBe(42);
    expect(counts.get('rate:conn-request:user-1')).toBe(4);
    // The per-user bucket is the control; the IP bucket is only a tripwire.
    expect(counts.get('rate:conn-request-ip:9.9.9.9')).toBe(3);
  });

  it('counts sign-in against the account, then against the IP', async () => {
    allowFirstAttempt();

    const result = await service.checkLogin('asha@acme.in', '1.2.3.4');

    expect(result.allowed).toBe(true);
    expect(mockRedis.expire).toHaveBeenCalledWith(
      'rate:login:asha@acme.in',
      60,
    );
    expect(mockRedis.expire).toHaveBeenCalledWith('rate:login-ip:1.2.3.4', 60);
  });

  it('stops at the per-account limit without spending the IP budget', async () => {
    mockRedis.incr.mockResolvedValue(6);
    mockRedis.ttl.mockResolvedValue(55);

    const result = await service.checkLogin('asha@acme.in', '1.2.3.4');

    expect(result.allowed).toBe(false);
    expect(result.retryAfter).toBe(55);
    // Only the account bucket was touched: the IP wall is checked second so a
    // blocked account never narrows the budget for everyone else on that IP.
    expect(mockRedis.incr).toHaveBeenCalledTimes(1);
  });

  it('lets many accounts behind one IP sign in', async () => {
    allowFirstAttempt();

    // 200 different students, same campus NAT address: each gets its own
    // account bucket, so none of them can lock the others out.
    for (let i = 0; i < 200; i++) {
      await expect(
        service.checkLogin(`student${i}@college.edu`, '49.36.1.1'),
      ).resolves.toMatchObject({ allowed: true });
    }

    expect(mockRedis.expire).toHaveBeenCalledWith(
      'rate:login:student199@college.edu',
      60,
    );
  });

  it('counts registration against the email, not the campus IP', async () => {
    allowFirstAttempt();

    await service.checkRegistration('asha@acme.in', '49.36.1.1');

    expect(mockRedis.expire).toHaveBeenCalledWith(
      'rate:registration:asha@acme.in',
      3600,
    );
    expect(mockRedis.expire).toHaveBeenCalledWith(
      'rate:registration-ip:49.36.1.1',
      3600,
    );
  });

  it('counts OTP requests per destination, then per IP', async () => {
    allowFirstAttempt();

    const result = await service.checkOtp('asha@acme.in', '1.2.3.4');

    expect(result.allowed).toBe(true);
    expect(mockRedis.expire).toHaveBeenCalledWith(
      'rate:otp:asha@acme.in',
      60,
    );
    expect(mockRedis.expire).toHaveBeenCalledWith('rate:otp-ip:1.2.3.4', 60);
  });

  it('counts authenticated traffic per user id, not per IP', async () => {
    allowFirstAttempt();

    await service.checkUser('a60b8a2c-4c2f-4ac2-87a5-909ca5d2ea5e');

    expect(mockRedis.expire).toHaveBeenCalledWith(
      'rate:user:a60b8a2c-4c2f-4ac2-87a5-909ca5d2ea5e',
      60,
    );
  });

  it('keeps the per-IP flood tripwire on a separate key', async () => {
    allowFirstAttempt();

    await service.checkIpCeiling('1.2.3.4');

    expect(mockRedis.expire).toHaveBeenCalledWith(
      'rate:ip-ceiling:1.2.3.4',
      60,
    );
  });

  it('keeps the anonymous floor on a separate key', async () => {
    allowFirstAttempt();

    await service.checkGlobal('1.2.3.4');

    expect(mockRedis.expire).toHaveBeenCalledWith('rate:global:1.2.3.4', 60);
  });
});
