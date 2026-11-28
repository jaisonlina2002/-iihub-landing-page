import {
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
} from '@nestjs/common';

import { httpRequestOf } from '../../../../libs/common/http-request.util';
import type { AuthenticatedRequest, SessionPrincipal } from './session.types';

export const IS_PUBLIC_KEY = 'isPublic';
export const IS_OPTIONAL_AUTH_KEY = 'isOptionalAuth';
export const IS_BACKGROUND_REQUEST_KEY = 'isBackgroundRequest';

/**
 * Opts a route (or a whole controller) out of SessionGuard. Every route is
 * protected unless it says otherwise, so a new endpoint cannot ship
 * unauthenticated by forgetting a decorator.
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/**
 * Tries to authenticate when a token is present, but allows anonymous access.
 * Use for endpoints that behave differently for signed-in and signed-out users.
 */
export const OptionalAuth = () => SetMetadata(IS_OPTIONAL_AUTH_KEY, true);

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
    httpRequestOf<AuthenticatedRequest>(context).auth,
);

/** The session if present; null for anonymous access on @OptionalAuth routes. */
export const OptionalSession = createParamDecorator(
  (_data: unknown, context: ExecutionContext): SessionPrincipal | null =>
    httpRequestOf<AuthenticatedRequest>(context)?.auth ?? null,
);
