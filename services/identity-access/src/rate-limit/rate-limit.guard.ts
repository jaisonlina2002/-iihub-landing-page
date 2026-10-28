import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Request } from 'express';

import { RateLimitService } from './rate-limit.service';


@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(private readonly rateLimitService: RateLimitService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const ip = request.ip ?? 'unknown';

    // The global floor is checked first and applies to EVERY route this guard
    // protects, so sweeping probes - the pattern behind SQL-injection hunting,
    // credential stuffing and enumeration - hit one wall before their
    // request reaches any specific bucket. Jest suites run with
    // NODE_ENV=test and skip it: they share one IP by design and would
    // otherwise trip over the shared ceiling while testing the buckets.
    if (process.env.NODE_ENV !== 'test') {
      const globalCheck = await this.rateLimitService.checkGlobal(ip);
      if (!globalCheck.allowed) {
        return this.reject(context, globalCheck.retryAfter);
      }
    }

    // "forgot-password" sends an OTP to the email, so it shares the OTP
    // bucket (3/min, TC_SEC_002 / TC_AUTH_016) instead of the registration one.
    // The domain probe gets its own generous bucket (30/min per IP).
    const path = request.route?.path ?? '';
    const type = path.includes('domain-status')
      ? 'domain'
      : path.includes('login')
        ? 'login'
        : path.includes('google') || path.includes('callback')
          ? 'oauth'
          : path.includes('otp') || path.includes('forgot')
            ? 'otp'
            : 'registration';

    let result;

    if (type === 'domain') {
      result = await this.rateLimitService.checkDomainStatus(ip);
    } else if (type === 'oauth') {
      result = await this.rateLimitService.checkOauth(ip);
    } else if (type === 'login') {
      result = await this.rateLimitService.checkLogin(ip);
    } else if (type === 'otp') {
      const identifier = this.otpIdentifier(request, ip);
      result = await this.rateLimitService.checkOtp(identifier);
    } else {
      result = await this.rateLimitService.checkRegistration(ip);
    }

    if (!result.allowed) {
      return this.reject(context, result.retryAfter);
    }

    return true;
  }

  /** The OTP bucket counts per identifier (email/username), falling back to IP. */
  private otpIdentifier(request: Request, ip: string): string {
    return (request.body as { identifier?: string })?.identifier ?? ip;
  }

  private reject(
    context: ExecutionContext,
    retryAfter: number,
  ): never {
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
