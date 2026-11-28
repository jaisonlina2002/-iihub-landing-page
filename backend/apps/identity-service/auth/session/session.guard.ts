import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { httpRequestOf } from '../../../../libs/common/http-request.util';
import { IS_BACKGROUND_REQUEST_KEY, IS_OPTIONAL_AUTH_KEY, IS_PUBLIC_KEY } from './session.decorators';
import { ACCESS_TOKEN_COOKIE, parseCookies } from './cookie.util';
import { SessionExpiredException } from './session-expired.exception';
import { SessionService } from './session.service';
import type { AuthenticatedRequest } from './session.types';

/**
 * Registered as a global guard (APP_GUARD), so it runs on every route that is
 * not marked @Public(). Any failure - no header, wrong scheme, bad signature,
 * expired token, dead session - is the same 401.
 *
 * Two equivalent credentials are accepted: the `Authorization: Bearer` header
 * (Postman, tests, service clients) and the httpOnly access-token cookie set
 * by login (browser flow).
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

    const isOptionalAuth = this.reflector.getAllAndOverride<boolean>(IS_OPTIONAL_AUTH_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    // A BACKGROUND request (M2-6-16A) - the unread count, the socket
    // heartbeat, a token refresh, the health check - must not count as a user
    // action. The session is still checked, but its idle window is not moved,
    // so an open tab that only polls is signed out after the idle window.
    const isBackground = this.reflector.getAllAndOverride<boolean>(
      IS_BACKGROUND_REQUEST_KEY,
      [context.getHandler(), context.getClass()],
    );

    const request = httpRequestOf<AuthenticatedRequest>(context);
    const [scheme, token] = (request.headers.authorization ?? '').split(' ');
    const bearer = scheme === 'Bearer' && token ? token : undefined;
    const cookie = parseCookies(request.headers.cookie)[ACCESS_TOKEN_COOKIE];
    const accessToken = bearer ?? cookie;

    if (!accessToken) {
      if (isOptionalAuth) return true;
      throw new SessionExpiredException();
    }

    request.auth = await this.sessions.authenticate(accessToken, !isBackground);
    return true;
  }
}
