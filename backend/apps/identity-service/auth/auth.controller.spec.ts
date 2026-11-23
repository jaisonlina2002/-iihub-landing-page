import { jest } from '@jest/globals';
import { HttpException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import type { Response } from 'express';

import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { AuditService } from '../../../libs/audit/audit.service';
import { OtpService } from '../otp/otp.service';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RegistrationService } from './registration/registration.service';
import { RateLimitService } from '../../../libs/rate-limit/rate-limit.service';
import { SessionService } from './session/session.service';
import { SessionEvictionNotifier } from './session/session-eviction.notifier';
import { SignInDeviceService } from './session/sign-in-device.service';
import { TrustedDeviceService } from './session/trusted-device.service';

describe('AuthController', () => {
  let controller: AuthController;
  let authService: AuthService;

  const mockSessions = {
    refresh: jest.fn<SessionService['refresh']>(),
    revoke: jest.fn<SessionService['revoke']>(),
    createSession: jest.fn<SessionService['createSession']>(),
  };

  const mockTrusted = {
    isTrusted: jest.fn<TrustedDeviceService['isTrusted']>(),
    issue: jest.fn<TrustedDeviceService['issue']>(),
    revokeAll: jest.fn<TrustedDeviceService['revokeAll']>(),
    resolveDevice: jest.fn<TrustedDeviceService['resolveDevice']>(),
  };

  // The sign-in path records the device; a known device raises no alert.
  const mockSignInDevice = {
    record: jest.fn<SignInDeviceService['record']>(async () => ({
      device: { id: 'd-1', label: 'Chrome on Windows', maskedIp: '203.0.113.x', lastSeenAt: new Date() },
      isNew: false,
      isFirstDevice: false,
      cookieValue: 'u-1.secret',
      deviceHash: 'hash-1',
      cookie: 'i2hub_did=u-1.secret',
    })),
  };

  // M2-6-16B: the sign-in tells the person when another session was signed out.
const mockEvictions = {
  notify: jest.fn<SessionEvictionNotifier['notify']>(async () => undefined),
};

const mockAudit = {
    logAction: jest.fn<AuditService['logAction']>(async () => undefined),
  };

  const mockRequest = (cookie?: string) =>
    ({
      ip: '203.0.113.7',
      headers: {
        'user-agent': 'jest',
        ...(cookie ? { cookie } : {}),
      },
    }) as never;

  const mockResponse = () => {
    const header = jest.fn();
    const append = jest.fn();
    return {
      header,
      append,
      response: { header, append } as unknown as Response,
    };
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
    mockTrusted.isTrusted.mockResolvedValue(false);
    mockTrusted.issue.mockResolvedValue('u-1.device-secret');
    mockTrusted.revokeAll.mockResolvedValue(0);
    mockRegistration.register.mockResolvedValue({ userId: 'u-1', verification: 'sent' });
    mockRegistration.completeEmailVerification.mockResolvedValue({
      id: 'u-1',
      email: 'user@example.com',
      accountRole: [],
      accountState: 'active',
    });
    mockSessions.createSession.mockResolvedValue({
      accessToken: 'a',
      refreshToken: 'r',
      tokenType: 'Bearer' as const,
      expiresIn: 1800,
      sessionId: 's-1',
      evictedSessionIds: [],
    });

    const mockRedis = {
      incr: jest.fn(),
      expire: jest.fn(),
      ttl: jest.fn(),
      get: jest.fn(),
      del: jest.fn(),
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
          provide: PrismaService,
          useValue: { user: { findUnique: jest.fn() } },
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
          provide: TrustedDeviceService,
          useValue: mockTrusted,
        },
        {
          provide: SignInDeviceService,
          useValue: mockSignInDevice,
        },
        {
          // M2-6-16B: the sign-in tells the person when another session was
          // signed out.
          provide: SessionEvictionNotifier,
          useValue: mockEvictions,
        },
        {
          provide: AuditService,
          useValue: mockAudit,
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
      firstName: 'Test',
      lastName: 'User',
      email: 'user@example.com',
      mobile: '9876543210',
      password: 'Password1!',
      acceptTerms: true,
    } as never;
    const request = {
      ip: '203.0.113.7',
      headers: { 'user-agent': 'jest' },
    } as never;

    it('provisions the account with the callerâ€™s IP and user agent', async () => {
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

  it('otp/verify with "remember this device" ticked also sets the 30-day device cookie', async () => {
    const { append, response } = mockResponse();
    const result = await controller.verifyOtp(
      { identifier: 'user@example.com', otp: '123456', rememberMe: true },
      response,
      mockRequest(),
    );

    expect(mockTrusted.issue).toHaveBeenCalledWith('u-1', 'jest');
    expect(result).toMatchObject({ deviceRemembered: true });
    const device = append.mock.calls
      .map((call) => String(call[1]))
      .find((c) => c.startsWith('i2hub_td='));
    expect(device).toContain('Max-Age=2592000');
    expect(device).toContain('Path=/api/auth');
    expect(device).toContain('HttpOnly');
  });

  it('otp/verify without the box leaves no device cookie', async () => {
    const { append, response } = mockResponse();
    const result = await controller.verifyOtp(
      { identifier: 'user@example.com', otp: '123456' },
      response,
      mockRequest(),
    );

    expect(mockTrusted.issue).not.toHaveBeenCalled();
    expect(result).not.toHaveProperty('deviceRemembered');
    expect(append.mock.calls.some((call) => String(call[1]).startsWith('i2hub_td='))).toBe(false);
  });

  it('otp/verify succeeds, creates the session and signs the person in (M2-4-03)', async () => {
    const { append, response } = mockResponse();
    const result = await controller.verifyOtp(
      { identifier: 'user@example.com', otp: '123456' },
      response,
      mockRequest(),
    );

    expect(mockOtpService.verify).toHaveBeenCalledWith(
      'user@example.com',
      '123456',
    );
    expect(mockRegistration.completeEmailVerification).toHaveBeenCalledWith(
      'user@example.com',
    );
    expect(mockSessions.createSession).toHaveBeenCalledWith('u-1', 'hash-1');
    expect(result).toMatchObject({
      message: 'Verification code verified',
      accountState: 'active',
      accessToken: 'a',
      refreshToken: 'r',
      user: { email: 'user@example.com', accountRole: [] },
    });
    const cookies = append.mock.calls.map((call) => String(call[1]));
    expect(cookies.some((c) => c.startsWith('i2hub_at=a;'))).toBe(true);
    expect(cookies.some((c) => c.startsWith('i2hub_rt=r;'))).toBe(true);
    expect(mockAudit.logAction).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'u-1',
        action: 'login',
        sessionId: 's-1',
        ipAddress: '203.0.113.7',
        userAgent: 'jest',
      }),
    );
  });

  it('otp/verify for an email with no account still confirms the code, without a session', async () => {
    mockRegistration.completeEmailVerification.mockResolvedValueOnce(null);

    const { append, response } = mockResponse();
    await expect(
      controller.verifyOtp(
        { identifier: 'nobody@example.com', otp: '123456' },
        response,
        mockRequest(),
      ),
    ).resolves.toEqual({ message: 'Verification code verified' });
    expect(mockSessions.createSession).not.toHaveBeenCalled();
    expect(append).not.toHaveBeenCalled();
  });

  it('otp/verify on a pending account confirms the code but does not sign in', async () => {
    mockRegistration.completeEmailVerification.mockResolvedValueOnce({
      id: 'u-2',
      email: 'org@example.com',
      accountRole: [],
      accountState: 'pending_approval',
    });

    const { append, response } = mockResponse();
    await expect(
      controller.verifyOtp(
        { identifier: 'org@example.com', otp: '123456' },
        response,
        mockRequest(),
      ),
    ).resolves.toEqual({
      message: 'Verification code verified',
      accountState: 'pending_approval',
    });
    expect(mockSessions.createSession).not.toHaveBeenCalled();
    expect(append).not.toHaveBeenCalled();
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
      controller.verifyOtp(
        { identifier: 'user@example.com', otp: '999999' },
        mockResponse().response,
        mockRequest(),
      ),
    ).rejects.toMatchObject({ status: 401 });
    expect(mockRegistration.completeEmailVerification).not.toHaveBeenCalled();
  });

  it('otp/resend re-issues when cooldown has passed', async () => {
    const result = await controller.resendOtp(
      { identifier: 'user@example.com' },
      mockRequest(),
      { header: jest.fn() } as never,
    );

    expect(mockOtpService.assertResendCooldown).toHaveBeenCalledWith(
      'user@example.com',
    );
    expect(mockOtpService.issue).toHaveBeenCalledWith('user@example.com');
    expect(result).toEqual({ message: 'Verification code sent' });
  });

  it('otp/resend greets the user by first name when the account exists', async () => {
    jest
      .spyOn(authService, 'findFirstNameByEmail')
      .mockResolvedValueOnce('Asha');

    await controller.resendOtp(
      { identifier: 'user@example.com' },
      mockRequest(),
      { header: jest.fn() } as never,
    );

    expect(mockOtpService.issue).toHaveBeenCalledWith('user@example.com', {
      name: 'Asha',
    });
  });

  it('otp/resend returns 429 with Retry-After when locked', async () => {
    mockOtpService.isLocked.mockResolvedValueOnce({ retryAfter: 45 });

    const header = jest.fn();

    await expect(
      controller.resendOtp(
        { identifier: 'user@example.com' },
        mockRequest(),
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
        mockRequest(),
        { header } as never,
      ),
    ).rejects.toMatchObject({ status: 429 });

    expect(header).toHaveBeenCalledWith('Retry-After', '30');
    expect(mockOtpService.issue).not.toHaveBeenCalled();
  });

  describe('login', () => {
    // A real DTO instance so the loginIdentifier getter works the same as
    // after ValidationPipe.transform (M2-4-04).
    const dto = Object.assign(new LoginDto(), {
      identifier: 'user@iihub.test',
      password: 'secret',
    });

    it('returns 429 with Retry-After while the email is locked', async () => {
      jest
        .spyOn(authService, 'isLoginLocked')
        .mockResolvedValue({ locked: true, retryAfter: 600 });
      const record = jest.spyOn(authService, 'recordFailedLogin');
      const { header, response } = mockResponse();

      const attempt = controller.login(dto, response, mockRequest());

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

    it('rejects bad credentials with the one generic 401 and counts the failure', async () => {
      jest
        .spyOn(authService, 'isLoginLocked')
        .mockResolvedValue({ locked: false, retryAfter: 0 });
      jest
        .spyOn(authService, 'validateCredentials')
        .mockResolvedValue(null);
      const record = jest
        .spyOn(authService, 'recordFailedLogin')
        .mockResolvedValue({ locked: false, count: 1, retryAfter: 900 });
      const clear = jest.spyOn(authService, 'clearFailedLogin');

      const attempt = controller.login(dto, mockResponse().response, mockRequest());

      await expect(attempt).rejects.toBeInstanceOf(HttpException);
      await attempt.catch((error: HttpException) => {
        expect(error.getStatus()).toBe(401);
        expect(error.getResponse()).toEqual({
          statusCode: 401,
          message: 'Invalid email or password',
        });
      });
      expect(record).toHaveBeenCalledWith(dto.identifier);
      expect(clear).not.toHaveBeenCalled();
      expect(mockSessions.createSession).not.toHaveBeenCalled();
      // The rejected attempt is audited as a failure (unknown email -> no actor).
      expect(mockAudit.logAction).toHaveBeenCalledTimes(1);
      expect(mockAudit.logAction).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'login_failed',
          result: 'failure',
          actorType: 'user',
          actorId: undefined,
        }),
      );
    });

    it('attributes a failed sign-in to the account when the email exists', async () => {
      jest
        .spyOn(authService, 'isLoginLocked')
        .mockResolvedValue({ locked: false, retryAfter: 0 });
      jest.spyOn(authService, 'validateCredentials').mockResolvedValue(null);
      jest
        .spyOn(authService, 'recordFailedLogin')
        .mockResolvedValue({ locked: false, count: 1, retryAfter: 900 });
      jest
        .spyOn(authService, 'findUserIdByIdentifier')
        .mockResolvedValue('user-id-1');

      await controller
        .login(dto, mockResponse().response, mockRequest())
        .catch(() => undefined);

      expect(mockAudit.logAction).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'login_failed',
          result: 'failure',
          actorId: 'user-id-1',
          entityId: 'user-id-1',
        }),
      );
    });

    it('still answers the generic 401 when the failure audit cannot be written', async () => {
      jest
        .spyOn(authService, 'isLoginLocked')
        .mockResolvedValue({ locked: false, retryAfter: 0 });
      jest.spyOn(authService, 'validateCredentials').mockResolvedValue(null);
      jest
        .spyOn(authService, 'recordFailedLogin')
        .mockResolvedValue({ locked: false, count: 1, retryAfter: 900 });
      mockAudit.logAction.mockRejectedValueOnce(new Error('db down'));

      const attempt = controller.login(
        dto,
        mockResponse().response,
        mockRequest(),
      );

      await expect(attempt).rejects.toBeInstanceOf(HttpException);
      await attempt.catch((error: HttpException) => {
        expect(error.getStatus()).toBe(401);
      });
    });

    it('returns 429 on the attempt that hits the failure limit', async () => {
      jest
        .spyOn(authService, 'isLoginLocked')
        .mockResolvedValue({ locked: false, retryAfter: 0 });
      jest
        .spyOn(authService, 'validateCredentials')
        .mockResolvedValue(null);
      jest
        .spyOn(authService, 'recordFailedLogin')
        .mockResolvedValue({ locked: true, count: 5, retryAfter: 842 });
      const { header, response } = mockResponse();

      const attempt = controller.login(dto, response, mockRequest());

      await expect(attempt).rejects.toBeInstanceOf(HttpException);
      await attempt.catch((error: HttpException) => {
        expect(error.getStatus()).toBe(429);
        expect(error.getResponse()).toEqual({
          statusCode: 429,
          message: 'Too many failed login attempts',
          retryAfter: 842,
        });
      });
      expect(header).toHaveBeenCalledWith('Retry-After', '842');
    });

    it('issues a login OTP, resets the counter and audits on success (two-step sign-in)', async () => {
      jest
        .spyOn(authService, 'isLoginLocked')
        .mockResolvedValue({ locked: false, retryAfter: 0 });
      jest
        .spyOn(authService, 'validateCredentials')
        .mockResolvedValue({
          userId: 'u-1',
          email: 'user@iihub.test',
          username: 'user',
          accountRole: ['student'],
          accountType: 'individual',
          firstName: 'User',
        });
      const clear = jest
        .spyOn(authService, 'clearFailedLogin')
        .mockResolvedValue(undefined);
      const record = jest.spyOn(authService, 'recordFailedLogin');
      const cooldown = jest
        .spyOn(mockOtpService, 'assertResendCooldown')
        .mockResolvedValue(undefined);
      const issue = jest
        .spyOn(mockOtpService, 'issue')
        .mockResolvedValue(undefined);
      mockAudit.logAction.mockResolvedValue(undefined);

      const { append, response } = mockResponse();
      const result = await controller.login(dto, response, mockRequest());

      // No session, no tokens: the code the person receives is the gate.
      expect(result).toEqual({
        otpSent: true,
        user: {
          email: 'user@iihub.test',
          username: 'user',
          accountRole: ['student'],
        },
      });
      expect(append).not.toHaveBeenCalled();
      expect(mockSessions.createSession).not.toHaveBeenCalled();
      expect(clear).toHaveBeenCalledWith(dto.identifier);
      expect(record).not.toHaveBeenCalled();
      expect(cooldown).toHaveBeenCalledWith('user@iihub.test');
      expect(issue).toHaveBeenCalledWith('user@iihub.test', { name: 'User' });
      expect(mockAudit.logAction).toHaveBeenCalledWith({
        actorId: 'u-1',
        actorType: 'user',
        action: 'login_otp_issued',
        entityType: 'user',
        entityId: 'u-1',
        ipAddress: '203.0.113.7',
        userAgent: 'jest',
      });
    });

    it('a remembered device skips the code: the password alone starts the session', async () => {
      jest.spyOn(authService, 'isLoginLocked').mockResolvedValue({ locked: false, retryAfter: 0 });
      jest.spyOn(authService, 'validateCredentials').mockResolvedValue({
        userId: 'u-1',
        email: 'user@iihub.test',
        username: 'user',
        accountRole: ['student'],
        accountType: 'individual',
        firstName: 'User',
      });
      jest.spyOn(authService, 'clearFailedLogin').mockResolvedValue(undefined);
      const issue = jest.spyOn(mockOtpService, 'issue').mockResolvedValue(undefined);
      mockTrusted.isTrusted.mockResolvedValue(true);

      const { append, response } = mockResponse();
      const result = await controller.login(dto, response, mockRequest('i2hub_td=u-1.device-secret'));

      expect(mockTrusted.isTrusted).toHaveBeenCalledWith('u-1', 'u-1.device-secret');
      expect(result).toMatchObject({
        otpSent: false,
        trustedDevice: true,
        accessToken: 'a',
        user: { email: 'user@iihub.test', username: 'user' },
      });
      expect(issue).not.toHaveBeenCalled();
      expect(mockSessions.createSession).toHaveBeenCalledWith('u-1', 'hash-1');
      const cookies = append.mock.calls.map((call) => String(call[1]));
      expect(cookies.some((c) => c.startsWith('i2hub_at=a;'))).toBe(true);
      expect(mockAudit.logAction).toHaveBeenCalledWith(
        expect.objectContaining({ actorId: 'u-1', action: 'login', sessionId: 's-1' }),
      );
    });

    it('a wrong password never reaches the device check', async () => {
      jest.spyOn(authService, 'isLoginLocked').mockResolvedValue({ locked: false, retryAfter: 0 });
      jest.spyOn(authService, 'validateCredentials').mockResolvedValue(null);
      jest
        .spyOn(authService, 'recordFailedLogin')
        .mockResolvedValue({ locked: false, count: 1, retryAfter: 900 });
      mockTrusted.isTrusted.mockResolvedValue(true);

      await controller
        .login(dto, mockResponse().response, mockRequest('i2hub_td=u-1.device-secret'))
        .catch(() => undefined);

      expect(mockTrusted.isTrusted).not.toHaveBeenCalled();
      expect(mockSessions.createSession).not.toHaveBeenCalled();
    });

    it('refuses a fresh OTP inside the resend cooldown with 429 + Retry-After', async () => {
      jest
        .spyOn(authService, 'isLoginLocked')
        .mockResolvedValue({ locked: false, retryAfter: 0 });
      jest
        .spyOn(authService, 'validateCredentials')
        .mockResolvedValue({
          userId: 'u-1',
          email: 'user@iihub.test',
          username: 'user',
          accountRole: ['student'],
          accountType: 'individual',
          firstName: null,
        });
      jest
        .spyOn(authService, 'clearFailedLogin')
        .mockResolvedValue(undefined);
      jest
        .spyOn(mockOtpService, 'assertResendCooldown')
        .mockRejectedValueOnce(
          new HttpException(
            {
              statusCode: 429,
              message: 'Please wait before requesting a new code',
              retryAfter: 42,
            },
            429,
          ),
        );
      const issue = jest
        .spyOn(mockOtpService, 'issue')
        .mockResolvedValue(undefined);

      const attempt = controller.login(dto, mockResponse().response, mockRequest());

      await expect(attempt).rejects.toMatchObject({ status: 429 });
      expect(issue).not.toHaveBeenCalled();
    });
  });

  describe('session endpoints', () => {
    const session = { userId: 'u-1', sessionId: 's-1' };

    /** What the client may see: the session ids stay on the server. */
    const PUBLIC_TOKENS = {
      accessToken: 'a',
      refreshToken: 'r',
      tokenType: 'Bearer',
      expiresIn: 1800,
    };

    it('refresh delegates to SessionService', async () => {
      mockSessions.refresh.mockResolvedValue({
        userId: 'u-1',
        sessionId: 's-1',
        ...PUBLIC_TOKENS,
        tokenType: 'Bearer' as const,
      });

      await expect(
        controller.refresh(
          { refreshToken: 'old' },
          mockRequest(),
          mockResponse().response,
        ),
        // The ids are used for the audit row and must not reach the client.
      ).resolves.toEqual(PUBLIC_TOKENS);
      expect(mockSessions.refresh).toHaveBeenCalledWith('old');
    });

    it('refresh falls back to the httpOnly cookie when no body is sent', async () => {
      mockSessions.refresh.mockResolvedValue({
        userId: 'u-1',
        sessionId: 's-1',
        ...PUBLIC_TOKENS,
        tokenType: 'Bearer' as const,
      });

      await expect(
        controller.refresh(
          {},
          mockRequest('i2hub_rt=from-cookie'),
          mockResponse().response,
        ),
      ).resolves.toEqual(PUBLIC_TOKENS);
      expect(mockSessions.refresh).toHaveBeenCalledWith('from-cookie');
    });

    it('refresh with neither body nor cookie is the generic 401', async () => {
      await expect(
        controller.refresh({}, mockRequest(), mockResponse().response),
      ).rejects.toMatchObject({
        response: { message: 'Session Expired - Please Login Again' },
      });
    });

    it('logout revokes the callerâ€™s own session, audits it and clears cookies', async () => {
      mockSessions.revoke.mockResolvedValue(undefined);
      mockAudit.logAction.mockResolvedValue(undefined);

      const { append, response } = mockResponse();
      await expect(
        controller.logout(session, mockRequest(), response),
      ).resolves.toEqual({
        message: 'Logged out',
      });
      expect(mockSessions.revoke).toHaveBeenCalledWith('u-1', 's-1');
      const cleared = append.mock.calls.map((call) => String(call[1]));
      expect(cleared.some((c) => c.startsWith('i2hub_at='))).toBe(true);
      expect(cleared.some((c) => c.startsWith('i2hub_rt='))).toBe(true);
      expect(mockAudit.logAction).toHaveBeenCalledWith(
        expect.objectContaining({
          actorId: 'u-1',
          actorType: 'user',
          action: 'logout',
          entityType: 'user',
          entityId: 'u-1',
          sessionId: 's-1',
          ipAddress: '203.0.113.7',
          userAgent: 'jest',
        }),
      );
    });

    it('me returns the session with the account profile', async () => {
      const profile = {
        id: 'u-1',
        fullName: 'Test User',
        email: 'me@iihub.test',
        phone: null,
        accountRole: 'student',
        accountState: 'active',
        emailVerified: true,
        accountType: 'individual',
        authProvider: 'google',
        passwordHash: null,
        createdAt: new Date('2026-10-01T00:00:00.000Z'),
      };
      jest
        .spyOn(authService, 'findUserProfile')
        .mockResolvedValue(profile as never);

      await expect(controller.me(session)).resolves.toEqual({
        userId: 'u-1',
        sessionId: 's-1',
        fullName: profile.fullName,
        email: profile.email,
        phone: profile.phone,
        accountRole: profile.accountRole,
        accountState: profile.accountState,
        emailVerified: profile.emailVerified,
        accountType: profile.accountType,
        hasPassword: false, // Google-only account: the hash is never returned
        authProvider: 'google',
        createdAt: profile.createdAt,
        dateOfBirth: null, // private; none added yet
      });
    });

    it('me falls back to the bare principal when no account row exists', async () => {
      jest.spyOn(authService, 'findUserProfile').mockResolvedValue(null);

      await expect(controller.me(session)).resolves.toEqual({
        userId: 'u-1',
        sessionId: 's-1',
      });
    });
  });

  // Sprint 3 verification (blocker B1): Master doc 9.4 asks for every
  // authentication event, so refresh / otp/verify / otp/resend must leave a
  // row just like register, login and logout already did.
  describe('audit rows for every authentication event', () => {
    const issued = {
      userId: 'u-1',
      sessionId: 's-1',
      accessToken: 'a',
      refreshToken: 'r',
      tokenType: 'Bearer' as const,
      expiresIn: 1800,
    };

    it('refresh writes a row naming the session it rotated', async () => {
      mockSessions.refresh.mockResolvedValue(issued);

      await controller.refresh(
        { refreshToken: 'old' },
        mockRequest(),
        mockResponse().response,
      );

      expect(mockAudit.logAction).toHaveBeenCalledWith({
        actorId: 'u-1',
        actorType: 'user',
        action: 'refresh',
        entityType: 'user',
        entityId: 'u-1',
        sessionId: 's-1',
        ipAddress: '203.0.113.7',
        userAgent: 'jest',
      });
    });

    it('otp/verify writes a row naming the account', async () => {
      // completeEmailVerification (default mock) returns account u-1.
      await controller.verifyOtp(
        { identifier: 'user@example.com', otp: '123456' },
        mockResponse().response,
        mockRequest(),
      );

      expect(mockAudit.logAction).toHaveBeenCalledWith({
        actorId: 'u-1',
        actorType: 'user',
        action: 'otp_verify',
        entityType: 'user',
        ipAddress: '203.0.113.7',
        userAgent: 'jest',
      });
    });

    it('otp/verify leaves the actor empty when no account exists', async () => {
      mockRegistration.completeEmailVerification.mockResolvedValueOnce(null);

      await controller.verifyOtp(
        { identifier: 'nobody@example.com', otp: '123456' },
        mockResponse().response,
        mockRequest(),
      );

      expect(mockAudit.logAction).toHaveBeenCalledWith({
        actorType: 'user',
        action: 'otp_verify',
        entityType: 'user',
        ipAddress: '203.0.113.7',
        userAgent: 'jest',
      });
    });

    it('otp/resend writes a row and never looks the account up', async () => {
      const lookup = jest.spyOn(authService, 'findUserIdByIdentifier');

      await controller.resendOtp(
        { identifier: 'user@example.com' },
        mockRequest(),
        { header: jest.fn() } as never,
      );

      expect(mockAudit.logAction).toHaveBeenCalledWith({
        actorType: 'user',
        action: 'otp_resend',
        entityType: 'user',
        ipAddress: '203.0.113.7',
        userAgent: 'jest',
      });
      // Resend must answer identically whether or not the account exists.
      expect(lookup).not.toHaveBeenCalled();
    });
  });
});
