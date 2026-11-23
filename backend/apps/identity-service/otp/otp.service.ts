import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { randomInt } from 'crypto';
import Redis from 'ioredis';

import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { OTP_POLICY, OTP_PROVIDER, OTP_REDIS_PREFIX } from './otp.constants';
import { OtpProvider } from './otp-provider.interface';

export type OtpVerifyResult =
  | { status: 'verified' }
  | { status: 'wrong'; attemptsRemaining: number }
  | { status: 'expired' }
  | { status: 'locked'; retryAfter: number };

@Injectable()
export class OtpService {
  private readonly logger = new Logger(OtpService.name);

  constructor(
    @Inject(REDIS_CLIENT)
    private readonly redis: Redis,
    @Inject(OTP_PROVIDER)
    private readonly provider: OtpProvider,
  ) {}

  generateCode(): string {
    return randomInt(0, 10 ** OTP_POLICY.CODE_LENGTH)
      .toString()
      .padStart(OTP_POLICY.CODE_LENGTH, '0');
  }

  private codeKey(identifier: string): string {
    return `${OTP_REDIS_PREFIX.CODE}${identifier}`;
  }

  private attemptsKey(identifier: string): string {
    return `${OTP_REDIS_PREFIX.ATTEMPTS}${identifier}`;
  }

  private cooldownKey(identifier: string): string {
    return `${OTP_REDIS_PREFIX.COOLDOWN}${identifier}`;
  }

  async issue(
    identifier: string,
    options: { mobile?: string; name?: string } = {},
  ): Promise<void> {
    const code = this.generateCode();

    await this.redis.set(
      this.codeKey(identifier),
      code,
      'EX',
      OTP_POLICY.EXPIRY_SECONDS,
    );
    await this.redis.del(this.attemptsKey(identifier));
    await this.redis.set(
      this.cooldownKey(identifier),
      '1',
      'EX',
      OTP_POLICY.RESEND_COOLDOWN_SECONDS,
    );

    if (options.name) {
      await this.provider.sendEmail(identifier, code, options.name);
    } else {
      await this.provider.sendEmail(identifier, code);
    }

    if (options.mobile) {
      await this.provider.sendSms(options.mobile, code);
    }

    // never log the code itself - only that it went out
    this.logger.log(`Email OTP issued to ${identifier}`);
  }

  /**
   * A code for flows other than sign-up (changing or verifying an email or
   * mobile number). The code lives under `key`, which is NOT the address it is
   * sent to, so it can never collide with a sign-up code for that address.
   * `deliver` sends it; verify it later with `verify(key, code)`.
   */
  async issueKeyed(
    key: string,
    deliver: (code: string) => Promise<void>,
  ): Promise<void> {
    const code = this.generateCode();

    await this.redis.set(this.codeKey(key), code, 'EX', OTP_POLICY.EXPIRY_SECONDS);
    await this.redis.del(this.attemptsKey(key));
    await this.redis.set(
      this.cooldownKey(key),
      '1',
      'EX',
      OTP_POLICY.RESEND_COOLDOWN_SECONDS,
    );

    await deliver(code);
    // never log the code itself - only that it went out
    this.logger.log(`Keyed OTP issued (${key.split(':')[0]})`);
  }

  /** `issueKeyed`, delivered by email. */
  issueEmailCode(key: string, to: string, name?: string): Promise<void> {
    return this.issueKeyed(key, (code) =>
      name ? this.provider.sendEmail(to, code, name) : this.provider.sendEmail(to, code),
    );
  }

  /** `issueKeyed`, delivered by SMS (silently skipped while CPASS_SMS_ENABLED is off). */
  issueSmsCode(key: string, to: string): Promise<void> {
    return this.issueKeyed(key, (code) => this.provider.sendSms(to, code));
  }

  async verify(identifier: string, code: string): Promise<OtpVerifyResult> {
    const locked = await this.isLocked(identifier);
    if (locked) {
      return locked;
    }

    const stored = await this.redis.get(this.codeKey(identifier));

    if (!stored) {
      return { status: 'expired' };
    }

    if (stored !== code) {
      const attempts = await this.redis.incr(this.attemptsKey(identifier));

      if (attempts === 1) {
        await this.redis.expire(
          this.attemptsKey(identifier),
          OTP_POLICY.EXPIRY_SECONDS,
        );
      }

      if (attempts >= OTP_POLICY.MAX_WRONG_ATTEMPTS) {
        const ttl = await this.redis.ttl(this.attemptsKey(identifier));
        return { status: 'locked', retryAfter: Math.max(ttl, 1) };
      }

      return {
        status: 'wrong',
        attemptsRemaining: OTP_POLICY.MAX_WRONG_ATTEMPTS - attempts,
      };
    }

    await this.redis.del(this.codeKey(identifier));
    await this.redis.del(this.attemptsKey(identifier));
    return { status: 'verified' };
  }

  async isLocked(
    identifier: string,
  ): Promise<{ status: 'locked'; retryAfter: number } | null> {
    const attempts = await this.redis.get(this.attemptsKey(identifier));

    if (attempts && Number(attempts) >= OTP_POLICY.MAX_WRONG_ATTEMPTS) {
      const ttl = await this.redis.ttl(this.attemptsKey(identifier));
      return { status: 'locked', retryAfter: Math.max(ttl, 1) };
    }

    return null;
  }

  /**
   * Enforces the 60-s resend cooldown before issuing a new code.
   * Throws 429 with Retry-After when the cooldown is still active.
   */
  async assertResendCooldown(identifier: string): Promise<void> {
    const ttl = await this.redis.ttl(this.cooldownKey(identifier));

    if (ttl > 0) {
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: 'Please wait before requesting a new code',
          retryAfter: ttl,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  /**
   * Maps verify results to the exact HTTP semantics the sprint plan requires:
   * wrong -> 401, expired -> 410, locked -> 429 + Retry-After.
   * 'verified' is a no-op - callers return their own success response.
   */
  verifyHttpResult(result: OtpVerifyResult): void {
    switch (result.status) {
      case 'wrong':
        throw new HttpException(
          {
            statusCode: HttpStatus.UNAUTHORIZED,
            message: 'Invalid verification code',
            attemptsRemaining: result.attemptsRemaining,
          },
          HttpStatus.UNAUTHORIZED,
        );
      case 'expired':
        throw new HttpException(
          {
            statusCode: HttpStatus.GONE,
            message: 'Verification code expired',
          },
          HttpStatus.GONE,
        );
      case 'locked':
        throw new HttpException(
          {
            statusCode: HttpStatus.TOO_MANY_REQUESTS,
            message: 'Too many incorrect attempts',
            retryAfter: result.retryAfter,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      default:
        return;
    }
  }
}
