import { jest } from '@jest/globals';
import { HttpException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import type { Response } from 'express';

import { REDIS_CLIENT } from '../redis/redis.constants';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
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
          provide: SessionService,
          useValue: mockSessions,
        },
        {
  provide: RateLimitService,
  useValue: {
    checkLogin: jest.fn(),
    checkOtp: jest.fn(),
    checkRegistration: jest.fn(),
  },
},
      ],
    }).compile();

    controller = module.get<AuthController>(AuthController);
    authService = module.get<AuthService>(AuthService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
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
      ['register', () => controller.register({ fullName: 'A', email: 'a@b.c', password: 'password1' }), 'Register endpoint stub'],
      ['otp/verify', () => controller.verifyOtp({ identifier: 'a@b.c', otp: '123456' }), 'OTP verification endpoint stub'],
      ['otp/resend', () => controller.resendOtp({ identifier: 'a@b.c' }), 'OTP resend endpoint stub'],
      ['callback', () => controller.callback({ code: 'c', state: 's' }), 'OAuth callback endpoint stub'],
    ])('%s', (_name, call, message) => {
      expect(call()).toEqual({ message });
    });
  });
});
