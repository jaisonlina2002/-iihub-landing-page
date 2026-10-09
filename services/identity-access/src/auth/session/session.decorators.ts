import {
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
} from '@nestjs/common';

import type { AuthenticatedRequest, SessionPrincipal } from './session.types';

export const IS_PUBLIC_KEY = 'isPublic';

/**
 * Opts a route (or a whole controller) out of SessionGuard. Every route is
 * protected unless it says otherwise, so a new endpoint cannot ship
 * unauthenticated by forgetting a decorator.
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** The session SessionGuard validated for this request. */
export const CurrentSession = createParamDecorator(
  (_data: unknown, context: ExecutionContext): SessionPrincipal =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().auth,
);
