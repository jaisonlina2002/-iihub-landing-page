import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { IS_PUBLIC_KEY } from './session.decorators';
import { SessionExpiredException } from './session-expired.exception';
import { SessionService } from './session.service';
import type { AuthenticatedRequest } from './session.types';

/**
 * Registered as a global guard (APP_GUARD), so it runs on every route that is
 * not marked @Public(). Any failure - no header, wrong scheme, bad signature,
 * expired token, dead session - is the same 401.
 */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const [scheme, token] = (request.headers.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !token) throw new SessionExpiredException();

    request.auth = await this.sessions.authenticate(token);
    return true;
  }
}
