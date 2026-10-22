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

    const ip = request.ip ?? 'unknown';

    let result;

    if (type === 'domain') {
      result = await this.rateLimitService.checkDomainStatus(ip);
    } else if (type === 'oauth') {
      result = await this.rateLimitService.checkOauth(ip);
    } else if (type === 'login') {
      result = await this.rateLimitService.checkLogin(ip);
    } else if (type === 'otp') {
      const identifier =
        (request.body as { identifier?: string })?.identifier ?? ip;
      result = await this.rateLimitService.checkOtp(identifier);
    } else {
      result = await this.rateLimitService.checkRegistration(ip);
    }

    if (!result.allowed) {
  const response = context.switchToHttp().getResponse();

  response.header('Retry-After', result.retryAfter.toString());

  throw new HttpException(
    {
      statusCode: 429,
      message: 'Too many requests',
      retryAfter: result.retryAfter,
    },
    HttpStatus.TOO_MANY_REQUESTS,
  );
}

    return true;
  }
}