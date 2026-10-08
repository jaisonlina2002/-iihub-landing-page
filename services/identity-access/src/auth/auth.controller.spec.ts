import { jest } from '@jest/globals';
import { HttpException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import type { Response } from 'express';

import { REDIS_CLIENT } from '../redis/redis.constants';
import { OtpService } from '../otp/otp.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { RegistrationService } from './registration/registration.service';
import { RateLimitService } from '../rate-limit/rate-limit.service';
import { SessionService } from './session/session.service';

describe('AuthController', () => {
  let controller: AuthController;
  let authService: AuthService;

  const mockSessions = {
    refresh: jest.fn<SessionService['refresh']>(),
    revoke: jest.fn<SessionService['revoke']>(),
  };

  const mockResponse = () => {
    const header = jest.fn();
    return { header, response: { header } as unknown as Response };
  };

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

  const mockRegistration = {
    register: jest.fn<RegistrationService['register']>(),
    completeEmailVerification: jest.fn<RegistrationService['completeEmailVerification']>(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockRegistration.register.mockResolvedValue({ userId: 'u-1', verification: 'sent' });
    mockRegistration.completeEmailVerification.mockResolvedValue({ accountState: 'active' });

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
        {
          provide: SessionService,
          useValue: mockSessions,
        },
        {
          provide: RegistrationService,
          useValue: mockRegistration,
        },
      ],
    }).compile();

    controller = module.get<AuthController>(AuthController);
    authService = module.get<AuthService>(AuthService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('register', () => {
    const dto = {
      fullName: 'Test User',
      email: 'user@example.com',
      mobile: '9876543210',
      password: 'Password1!',
      accountRole: 'student',
      acceptTerms: true,
    } as never;
    const request = {
      ip: '203.0.113.7',
      headers: { 'user-agent': 'jest' },
    } as never;

    it('provisions the account with the caller’s IP and user agent', async () => {
      const result = await controller.register(dto, request);

      expect(mockRegistration.register).toHaveBeenCalledWith(dto, {
        ipAddress: '203.0.113.7',
        userAgent: 'jest',
      });
      expect(result).toEqual({
        message: 'Verification code sent',
        verification: 'sent',
      });
    });

    it('still succeeds when the code could not be sent, and says so', async () => {
      mockRegistration.register.mockResolvedValueOnce({
        userId: 'u-1',
        verification: 'failed',
      });

      await expect(controller.register(dto, request)).resolves.toEqual({
        message:
          'Account created, but the verification code could not be sent. Please use Resend.',
        verification: 'failed',
      });
    });
  });

  it('otp/verify succeeds and reports the advanced account state', async () => {
    const result = await controller.verifyOtp({
      identifier: 'user@example.com',
      otp: '123456',
    });

    expect(mockOtpService.verify).toHaveBeenCalledWith(
      'user@example.com',
      '123456',
    );
    expect(mockRegistration.completeEmailVerification).toHaveBeenCalledWith(
      'user@example.com',
    );
    expect(result).toEqual({
      message: 'Verification code verified',
      accountState: 'active',
    });
  });

  it('otp/verify for an email with no account still confirms the code', async () => {
    mockRegistration.completeEmailVerification.mockResolvedValueOnce(null);

    await expect(
      controller.verifyOtp({ identifier: 'nobody@example.com', otp: '123456' }),
    ).resolves.toEqual({ message: 'Verification code verified' });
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
    expect(mockRegistration.completeEmailVerification).not.toHaveBeenCalled();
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

  describe('login', () => {
    const dto = { email: 'user@iihub.test', password: 'secret' };

    it('returns 429 with Retry-After while the email is locked', async () => {
      jest
        .spyOn(authService, 'isLoginLocked')
        .mockResolvedValue({ locked: true, retryAfter: 600 });
      const record = jest.spyOn(authService, 'recordFailedLogin');
      const { header, response } = mockResponse();

      const attempt = controller.login(dto, response);

      await expect(attempt).rejects.toBeInstanceOf(HttpException);
      await attempt.catch((error: HttpException) => {
        expect(error.getStatus()).toBe(429);
        expect(error.getResponse()).toEqual({
          statusCode: 429,
          message: 'Too many failed login attempts',
          retryAfter: 600,
        });
      });
      expect(header).toHaveBeenCalledWith('Retry-After', '600');
      expect(record).not.toHaveBeenCalled();
    });

    it('records the attempt when not locked', async () => {
      jest
        .spyOn(authService, 'isLoginLocked')
        .mockResolvedValue({ locked: false, retryAfter: 0 });
      const record = jest
        .spyOn(authService, 'recordFailedLogin')
        .mockResolvedValue({ locked: false, count: 1, retryAfter: 900 });

      await expect(controller.login(dto, mockResponse().response)).resolves.toEqual({
        message: 'Login endpoint stub',
      });
      expect(record).toHaveBeenCalledWith(dto.email);
    });
  });

  describe('session endpoints', () => {
    const session = { userId: 'u-1', sessionId: 's-1' };

    it('refresh delegates to SessionService', async () => {
      const tokens = {
        accessToken: 'a',
        refreshToken: 'r',
        tokenType: 'Bearer' as const,
        expiresIn: 1800,
      };
      mockSessions.refresh.mockResolvedValue(tokens);

      await expect(controller.refresh({ refreshToken: 'old' })).resolves.toBe(tokens);
      expect(mockSessions.refresh).toHaveBeenCalledWith('old');
    });

    it('logout revokes the caller’s own session', async () => {
      mockSessions.revoke.mockResolvedValue(undefined);

      await expect(controller.logout(session)).resolves.toEqual({
        message: 'Logged out',
      });
      expect(mockSessions.revoke).toHaveBeenCalledWith('u-1', 's-1');
    });

    it('me returns the authenticated session', () => {
      expect(controller.me(session)).toBe(session);
    });
  });

  describe('stubs not yet implemented', () => {
    it.each([
      ['callback', () => controller.callback({ code: 'c', state: 's' }), 'OAuth callback endpoint stub'],
    ])('%s', (_name, call, message) => {
      expect(call()).toEqual({ message });
    });
  });
});
