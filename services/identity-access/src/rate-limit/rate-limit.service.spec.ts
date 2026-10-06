import { jest } from '@jest/globals';
import { Test, TestingModule } from '@nestjs/testing';

import { REDIS_CLIENT } from '../redis/redis.constants';
import { RateLimitService } from './rate-limit.service';

describe('RateLimitService', () => {
  let service: RateLimitService;

  const mockRedis = {
    incr: jest.fn() as jest.MockedFunction<() => Promise<number>>,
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

  it('should allow requests within the configured limit', async () => {
    mockRedis.incr.mockResolvedValue(1);
    mockRedis.ttl.mockResolvedValue(60);

    const result = await service.checkLogin('127.0.0.1');

    expect(result.allowed).toBe(true);
    expect(result.count).toBe(1);
    expect(result.retryAfter).toBe(60);
    expect(mockRedis.expire).toHaveBeenCalledWith(
      'rate:login:127.0.0.1',
      60,
    );
  });

  it('should reject requests after the configured limit', async () => {
    mockRedis.incr.mockResolvedValue(6);
    mockRedis.ttl.mockResolvedValue(55);

    const result = await service.checkLogin('127.0.0.1');

    expect(result.allowed).toBe(false);
    expect(result.count).toBe(6);
    expect(result.retryAfter).toBe(55);
  });

  it('should configure the OTP limit correctly', async () => {
    mockRedis.incr.mockResolvedValue(4);
    mockRedis.ttl.mockResolvedValue(45);

    const result = await service.checkOtp('test@example.com');

    expect(result.allowed).toBe(false);
    expect(result.count).toBe(4);
  });

  it('should configure the registration limit correctly', async () => {
    mockRedis.incr.mockResolvedValue(6);
    mockRedis.ttl.mockResolvedValue(3599);

    const result = await service.checkRegistration('127.0.0.1');

    expect(result.allowed).toBe(false);
    expect(result.count).toBe(6);
    
  });
});

