import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Request } from 'express';

import type { AuthenticatedRequest } from '../auth/session/session.types';
import { RateLimitService } from './rate-limit.service';

/** The buckets that exist because a sign-in/sign-up path has no identity yet. */
type AuthBucket = 'domain' | 'login' | 'oauth' | 'otp' | 'registration';

/** Longest identifier we will put in a Redis key (RFC 5321 address limit). */
const MAX_KEY_PART = 254;

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(private readonly rateLimitService: RateLimitService) {}

  /**
   * Registered as a global guard, so there are exactly two kinds of request:
   *
   *   - authenticated: the floor is counted per user id, so a thousand people
   *     behind one campus/router IP never share a budget;
   *   - anonymous: the floor is counted per IP, and only the routes with an
   *     identity to key on (login, register, OTP) get a tighter bucket.
   *
   * Every check in one request is awaited in a fixed order - floor, then the
   * route bucket - so a failing check never consumes a narrower budget.
   */
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const ip = request.ip ?? 'unknown';

    // Jest suites share one IP by design, so the floors are off under test
    // (the route buckets are still enforced, because suites assert them).
    const isTest = process.env.NODE_ENV === 'test';

    if (!isTest) {
      const floor = request.auth?.userId
        ? await this.rateLimitService.checkUser(request.auth.userId)
        : await this.rateLimitService.checkGlobal(ip);

      if (!floor.allowed) {
        return this.reject(context, floor.retryAfter);
      }

      // Authenticated requests also carry a very loose per-IP tripwire, so a
      // single source cannot use many accounts to generate absurd volume.
      if (request.auth?.userId) {
        const ceiling = await this.rateLimitService.checkIpCeiling(ip);
        if (!ceiling.allowed) {
          return this.reject(context, ceiling.retryAfter);
        }
      }
    }

    // Per-person route buckets on authenticated routes. Enforced under test
    // too, like the sign-in buckets, because the suites assert them.
    const userId = request.auth?.userId;
    if (userId && request.method === 'GET' && request.route?.path === '/api/notifications') {
      const listed = await this.rateLimitService.checkNotificationsList(userId);
      if (!listed.allowed) {
        return this.reject(context, listed.retryAfter);
      }
      return true;
    }

    const bucket = this.bucketFor(request.route?.path ?? '');
    if (!bucket) return true;

    const identity = this.identityFor(bucket, request, ip);

    const result =
      bucket === 'login'
        ? await this.rateLimitService.checkLogin(identity, ip)
        : bucket === 'otp'
          ? await this.rateLimitService.checkOtp(identity, ip)
          : bucket === 'registration'
            ? await this.rateLimitService.checkRegistration(identity, ip)
            : bucket === 'oauth'
              ? await this.rateLimitService.checkOauth(ip)
              : await this.rateLimitService.checkDomainStatus(ip);

    if (!result.allowed) {
      return this.reject(context, result.retryAfter);
    }

    return true;
  }

  /**
   * Which bucket a path belongs to, or null for ordinary traffic. Deliberately
   * an allow-list: the previous fallback treated every unmatched route as a
   * registration attempt, which was harmless while the guard was attached to
   * auth routes by hand and catastrophic once it runs globally.
   *
   * `otp/verify` is excluded on purpose. Its 3/min bucket is for *requesting*
   * codes; applying it to verification would answer the 4th wrong code with a
   * generic 429, and the "attempts remaining" 401s plus the 5-wrong-code
   * lockout (OtpService) could never be reached.
   */
  private bucketFor(path: string): AuthBucket | null {
    if (path.includes('otp/verify')) return null;
    if (path.includes('domain-status')) return 'domain';
    if (path.includes('login')) return 'login';
    if (path.includes('google') || path.includes('callback')) return 'oauth';
    if (path.includes('otp') || path.includes('forgot')) return 'otp';
    if (path.includes('register')) return 'registration';
    return null;
  }

  /**
   * The identity a bucket should count against. Guards run before the
   * validation pipe, so these values are unvalidated: normalise and cap them,
   * and fall back to the IP when absent or unusable, otherwise a crafted
   * identifier could mint unlimited Redis keys.
   */
  private identityFor(
    bucket: AuthBucket,
    request: AuthenticatedRequest,
    ip: string,
  ): string {
    const body = (request.body ?? {}) as Record<string, unknown>;

    switch (bucket) {
      case 'login':
        return keyPart(body.loginIdentifier) ?? ip;
      case 'otp':
        return keyPart(body.identifier) ?? ip;
      case 'registration':
        return keyPart(body.email) ?? ip;
      default:
        return ip;
    }
  }

  private reject(context: ExecutionContext, retryAfter: number): never {
    const response = context.switchToHttp().getResponse();

    response.header('Retry-After', retryAfter.toString());

    throw new HttpException(
      {
        statusCode: 429,
        message: 'Too many requests',
        retryAfter,
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}

/** Lower-cased, trimmed, length-capped, and stripped of key-breaking characters. */
function keyPart(value: unknown): string | null {
  if (typeof value !== 'string') return null;

  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return null;

  return trimmed.replace(/[^a-z0-9@._+-]/g, '_').slice(0, MAX_KEY_PART);
}
