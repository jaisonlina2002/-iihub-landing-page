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
    const type = request.route?.path?.includes('login')
      ? 'login'
      : request.route?.path?.includes('otp')
        ? 'otp'
        : 'registration';

    const ip = request.ip ?? 'unknown';

    let result;

    if (type === 'login') {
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