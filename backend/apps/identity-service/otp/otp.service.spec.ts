import { jest } from '@jest/globals';
import { HttpException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { OTP_POLICY, OTP_PROVIDER } from './otp.constants';
import { OtpProvider } from './otp-provider.interface';
import { OtpService } from './otp.service';

describe('OtpService', () => {
  let service: OtpService;

  const store = new Map<string, string>();

  const mockRedis = {
    get: jest.fn() as jest.MockedFunction<(key: string) => Promise<string | null>>,
    set: jest.fn() as jest.MockedFunction<(...args: unknown[]) => Promise<string>>,
    del: jest.fn() as jest.MockedFunction<(key: string) => Promise<number>>,
    incr: jest.fn() as jest.MockedFunction<(key: string) => Promise<number>>,
    expire: jest.fn() as jest.MockedFunction<(key: string, ttl: number) => Promise<number>>,
    ttl: jest.fn() as jest.MockedFunction<(key: string) => Promise<number>>,
  };

  const mockProvider: jest.Mocked<OtpProvider> = {
    name: 'local',
    sendEmail: jest.fn(async () => undefined) as jest.MockedFunction<OtpProvider['sendEmail']>,
    sendSms: jest.fn(async () => undefined) as jest.MockedFunction<OtpProvider['sendSms']>,
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    store.clear();

    mockRedis.get.mockImplementation(async (key) => store.get(String(key)) ?? null);
    mockRedis.set.mockImplementation(async (key, value) => {
      store.set(String(key), String(value));
      return 'OK';
    });
    mockRedis.del.mockImplementation(async (key) => (store.delete(String(key)) ? 1 : 0));
    mockRedis.incr.mockImplementation(async (key) => {
      const k = String(key);
      const next = Number(store.get(k) ?? '0') + 1;
      store.set(k, String(next));
      return next;
    });
    mockRedis.ttl.mockImplementation(async () => 600);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OtpService,
        { provide: REDIS_CLIENT, useValue: mockRedis },
        { provide: OTP_PROVIDER, useValue: mockProvider },
      ],
    }).compile();

    service = module.get<OtpService>(OtpService);
  });

  describe('policy constants (M2-3-05 DO #4)', () => {
    it('uses a 6-digit code', () => {
      expect(OTP_POLICY.CODE_LENGTH).toBe(6);
      expect(service.generateCode()).toMatch(/^\d{6}$/);
    });

    it('expires codes after 10 minutes', () => {
      expect(OTP_POLICY.EXPIRY_SECONDS).toBe(10 * 60);
    });

    it('locks after 5 wrong attempts', () => {
      expect(OTP_POLICY.MAX_WRONG_ATTEMPTS).toBe(5);
    });

    it('enforces a 60-second resend cooldown', () => {
      expect(OTP_POLICY.RESEND_COOLDOWN_SECONDS).toBe(60);
    });
  });

  describe('issue', () => {
    it('stores the code with a 10-minute TTL and sends email', async () => {
      await service.issue('user@example.com');

      expect(mockRedis.set).toHaveBeenCalledWith(
        'otp:code:user@example.com',
        expect.any(String),
        'EX',
        600,
      );
      expect(mockProvider.sendEmail).toHaveBeenCalledWith(
        'user@example.com',
        expect.stringMatching(/^\d{6}$/),
      );
    });

    it('passes the user name to the email provider when given', async () => {
      await service.issue('user@example.com', { name: 'Asha Rao' });

      expect(mockProvider.sendEmail).toHaveBeenCalledWith(
        'user@example.com',
        expect.stringMatching(/^\d{6}$/),
        'Asha Rao',
      );
    });

    it('starts the 60-s resend cooldown on issue', async () => {
      await service.issue('user@example.com');

      expect(mockRedis.set).toHaveBeenCalledWith(
        'otp:cooldown:user@example.com',
        '1',
        'EX',
        60,
      );
    });

    it('sends SMS too when a mobile number is provided', async () => {
      await service.issue('user@example.com', { mobile: '9876543210' });

      expect(mockProvider.sendSms).toHaveBeenCalledWith(
        '9876543210',
        expect.stringMatching(/^\d{6}$/),
      );
    });
  });

  describe('verify', () => {
    const issueAndGetCode = async (identifier: string) => {
      let sentCode = '';
      mockProvider.sendEmail.mockImplementation(async (_to, code) => {
        sentCode = code;
      });
      await service.issue(identifier);
      return sentCode;
    };

    it('verifies the correct code', async () => {
      const code = await issueAndGetCode('user@example.com');

      const result = await service.verify('user@example.com', code);

      expect(result).toEqual({ status: 'verified' });
      // code must be single-use
      expect(store.has('otp:code:user@example.com')).toBe(false);
    });

    it('rejects a wrong code with attempts remaining', async () => {
      await issueAndGetCode('user@example.com');

      const result = await service.verify('user@example.com', '000000');

      expect(result.status).toBe('wrong');
      if (result.status === 'wrong') {
        expect(result.attemptsRemaining).toBe(4);
      }
    });

    it('locks after 5 wrong attempts and reports retryAfter', async () => {
      await issueAndGetCode('user@example.com');

      let last: Awaited<ReturnType<typeof service.verify>> = { status: 'wrong', attemptsRemaining: 5 };
      for (let i = 0; i < OTP_POLICY.MAX_WRONG_ATTEMPTS; i++) {
        last = await service.verify('user@example.com', '999999');
      }

      expect(last.status).toBe('locked');
      if (last.status === 'locked') {
        expect(last.retryAfter).toBeGreaterThan(0);
      }
      expect(await service.isLocked('user@example.com')).not.toBeNull();
    });

    it('returns expired when no code was issued', async () => {
      const result = await service.verify('nobody@example.com', '123456');

      expect(result).toEqual({ status: 'expired' });
    });
  });

  describe('resend cooldown', () => {
    it('throws 429 with retryAfter inside the 60-s window', async () => {
      mockRedis.ttl.mockResolvedValue(45);

      await expect(
        service.assertResendCooldown('user@example.com'),
      ).rejects.toMatchObject({
        status: 429,
        response: expect.objectContaining({ retryAfter: 45 }),
      });
    });

    it('allows resend once the cooldown has passed', async () => {
      mockRedis.ttl.mockResolvedValue(-2);

      await expect(
        service.assertResendCooldown('user@example.com'),
      ).resolves.toBeUndefined();
    });
  });

  describe('coverage gaps: verifyHttpResult + locked re-entry', () => {
    const attempt = (fn: () => unknown): HttpException | null => {
      try {
        fn();
        return null;
      } catch (e) {
        return e as HttpException;
      }
    };

    it('TC_SEC_002: verify returns locked without checking code when lockout active', async () => {
      // lock exists, NO code stored → must return 'locked', not 'expired'
      store.set(
        'otp:attempts:user@example.com',
        String(OTP_POLICY.MAX_WRONG_ATTEMPTS),
      );

      const result = await service.verify('user@example.com', '123456');

      expect(result.status).toBe('locked');
      if (result.status === 'locked') {
        expect(result.retryAfter).toBeGreaterThan(0);
      }
    });

    it('TC_AUTH_005: wrong code maps to 401 with attemptsRemaining', () => {
      const err = attempt(() =>
        service.verifyHttpResult({ status: 'wrong', attemptsRemaining: 4 }),
      );

      expect(err).not.toBeNull();
      expect(err!.getStatus()).toBe(401);
      expect(err!.getResponse()).toMatchObject({
        statusCode: 401,
        attemptsRemaining: 4,
        message: 'Invalid verification code',
      });
    });

    it('TC_AUTH_005: expired code maps to 410 Gone', () => {
      const err = attempt(() =>
        service.verifyHttpResult({ status: 'expired' }),
      );

      expect(err).not.toBeNull();
      expect(err!.getStatus()).toBe(410);
      expect(err!.getResponse()).toMatchObject({
        statusCode: 410,
        message: 'Verification code expired',
      });
    });

    it('TC_SEC_002: locked maps to 429 with retryAfter', () => {
      const err = attempt(() =>
        service.verifyHttpResult({ status: 'locked', retryAfter: 60 }),
      );

      expect(err).not.toBeNull();
      expect(err!.getStatus()).toBe(429);
      expect(err!.getResponse()).toMatchObject({
        statusCode: 429,
        retryAfter: 60,
        message: 'Too many incorrect attempts',
      });
    });

    it('TC_AUTH_005: verified is a no-op (no exception thrown)', () => {
      expect(() =>
        service.verifyHttpResult({ status: 'verified' }),
      ).not.toThrow();
    });
  });
});
