import {
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
} from '@nestjs/common';

import type { AuthenticatedRequest, SessionPrincipal } from './session.types';

export const IS_PUBLIC_KEY = 'isPublic';
export const IS_BACKGROUND_REQUEST_KEY = 'isBackgroundRequest';

/**
 * Opts a route (or a whole controller) out of SessionGuard. Every route is
 * protected unless it says otherwise, so a new endpoint cannot ship
 * unauthenticated by forgetting a decorator.
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/**
 * Marks a route as a BACKGROUND request (M2-6-16A).
 *
 * A background route - the unread count, the socket heartbeat, a token
 * refresh, the health check - checks that the session is alive but does NOT
 * count as a user action. Without this, an open tab that only polls would
 * keep its session alive forever and the idle timeout would never fire.
 *
 * A user-initiated route needs no decorator: it counts as activity by
 * default.
 */
export const BackgroundRequest = () => SetMetadata(IS_BACKGROUND_REQUEST_KEY, true);

/** The session SessionGuard validated for this request. */
export const CurrentSession = createParamDecorator(
  (_data: unknown, context: ExecutionContext): SessionPrincipal =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().auth,
);
