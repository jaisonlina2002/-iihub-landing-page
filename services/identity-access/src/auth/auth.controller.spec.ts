import { jest } from '@jest/globals';
import { HttpException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { REDIS_CLIENT } from '../redis/redis.constants';
import { OtpService } from '../otp/otp.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { RateLimitService } from '../rate-limit/rate-limit.service';

describe('AuthController', () => {
  let controller: AuthController;

  const mockOtpService = {
    issue: jest.fn(async (): Promise<void> => undefined),
    verify: jest.fn(
      async (): Promise<{
        status: 'verified' | 'wrong' | 'expired' | 'locked';
        attemptsRemaining?: number;
        retryAfter?: number;
      }> => ({ status: 'verified' }),
    ),
    isLocked: jest.fn(
      async (): Promise<{ retryAfter: number } | null> => null,
    ),
    assertResendCooldown: jest.fn(async (): Promise<void> => undefined),
    verifyHttpResult: jest.fn((): void => undefined),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const mockRedis = {
      incr: jest.fn(),
      expire: jest.fn(),
      ttl: jest.fn(),
      get: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        AuthService,
        {
          provide: REDIS_CLIENT,
          useValue: mockRedis,
        },
        {
          provide: RateLimitService,
          useValue: {
            checkLogin: jest.fn(),
            checkOtp: jest.fn(),
            checkRegistration: jest.fn(),
          },
        },
        {
          provide: OtpService,
          useValue: mockOtpService,
        },
      ],
    }).compile();

    controller = module.get<AuthController>(AuthController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('register issues an OTP to the given email', async () => {
    const result = await controller.register({
      fullName: 'Test User',
      email: 'user@example.com',
      password: 'Password1!',
    } as never);

    expect(mockOtpService.issue).toHaveBeenCalledWith('user@example.com');
    expect(result).toEqual({ message: 'Verification code sent' });
  });

  it('otp/verify succeeds when OtpService verifies the code', async () => {
    const result = await controller.verifyOtp({
      identifier: 'user@example.com',
      otp: '123456',
    });

    expect(mockOtpService.verify).toHaveBeenCalledWith(
      'user@example.com',
      '123456',
    );
    expect(result).toEqual({ message: 'Verification code verified' });
  });

  it('otp/verify surfaces HTTP errors from verifyHttpResult', async () => {
    mockOtpService.verify.mockResolvedValueOnce({
      status: 'wrong' as const,
      attemptsRemaining: 4,
    });
    mockOtpService.verifyHttpResult.mockImplementation(() => {
      throw new HttpException(
        { statusCode: 401, message: 'Invalid verification code' },
        401,
      );
    });

    await expect(
      controller.verifyOtp({ identifier: 'user@example.com', otp: '999999' }),
    ).rejects.toMatchObject({ status: 401 });
  });

  it('otp/resend re-issues when cooldown has passed', async () => {
    const result = await controller.resendOtp(
      { identifier: 'user@example.com' },
      { header: jest.fn() } as never,
    );

    expect(mockOtpService.assertResendCooldown).toHaveBeenCalledWith(
      'user@example.com',
    );
    expect(mockOtpService.issue).toHaveBeenCalledWith('user@example.com');
    expect(result).toEqual({ message: 'Verification code sent' });
  });

  it('otp/resend returns 429 with Retry-After when locked', async () => {
    mockOtpService.isLocked.mockResolvedValueOnce({ retryAfter: 45 });

    const header = jest.fn();

    await expect(
      controller.resendOtp(
        { identifier: 'user@example.com' },
        { header } as never,
      ),
    ).rejects.toMatchObject({ status: 429 });

    expect(header).toHaveBeenCalledWith('Retry-After', '45');
    expect(mockOtpService.issue).not.toHaveBeenCalled();
  });

  it('otp/resend inside cooldown propagates 429 and sets Retry-After', async () => {
    mockOtpService.assertResendCooldown.mockRejectedValueOnce(
      new HttpException(
        { statusCode: 429, message: 'Too soon', retryAfter: 30 },
        429,
      ),
    );

    const header = jest.fn();

    await expect(
      controller.resendOtp(
        { identifier: 'user@example.com' },
        { header } as never,
      ),
    ).rejects.toMatchObject({ status: 429 });

    expect(header).toHaveBeenCalledWith('Retry-After', '30');
    expect(mockOtpService.issue).not.toHaveBeenCalled();
  });
});
