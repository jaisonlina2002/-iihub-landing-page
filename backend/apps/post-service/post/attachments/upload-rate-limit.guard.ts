import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import type { Response } from 'express';

import type { AuthenticatedRequest } from '../../../identity-service/auth/session/session.types';
import { RateLimitService } from '../../../../libs/rate-limit/rate-limit.service';

/**
 * Per-person upload limit (20 a minute, 200 a day). A guard, not a check in the
 * handler, because guards run before FileInterceptor: a refused upload is
 * answered with 429 before multer writes a single byte to disk. The global
 * SessionGuard has already put the person on request.auth.
 */
@Injectable()
export class UploadRateLimitGuard implements CanActivate {
  constructor(private readonly rateLimit: RateLimitService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const userId = (http.getRequest<AuthenticatedRequest>().auth as AuthenticatedRequest['auth'] | undefined)?.userId;
    if (!userId) return true; // SessionGuard answers 401 for these first.

    const limit = await this.rateLimit.checkUpload(userId);
    if (limit.allowed) return true;

    http.getResponse<Response>().header('Retry-After', String(limit.retryAfter));
    throw new HttpException(
      { statusCode: 429, message: 'Too many uploads. Please wait and try again.', retryAfter: limit.retryAfter },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}
