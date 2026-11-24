import { SetMetadata } from '@nestjs/common';

import type { AccountType } from './rbac.types';

export const REQUIRE_ACCOUNT_TYPES_KEY = 'rbac:requireAccountTypes';
export const ORG_ADMIN_KEY = 'rbac:orgAdmin';
export const INSTITUTION_ADMIN_KEY = 'rbac:institutionAdmin';
export const PLATFORM_ADMIN_KEY = 'rbac:platformAdmin';

/**
 * Allows only users whose users.account_type row matches one of the given
 * types. Personas (account_role) are deliberately not an input - they never
 * grant server permissions (M2-4-02, DO.1).
 */
export const RequireAccountTypes = (...types: AccountType[]) =>
  SetMetadata(REQUIRE_ACCOUNT_TYPES_KEY, types);

/**
 * Organisation-only route. RbacGuard resolves the caller's organisation from
 * their single active admin membership (session-derived, never from the
 * request) and stores it on request.rbac.orgId; non-admins and accounts that
 * are not fully approved get 403 (M2-4-02, DO.2).
 */
export const OrgAdmin = () => SetMetadata(ORG_ADMIN_KEY, true);

/** Institution equivalent of @OrgAdmin() (M2-4-02, DO.2). */
export const InstitutionAdmin = () =>
  SetMetadata(INSTITUTION_ADMIN_KEY, true);

/**
 * Platform-admin-only route. It carries its own credential - a token with the
 * platform_admin audience in the i2hub_pa cookie or Bearer header - instead
 * of a user session; a normal user token always fails here (M2-4-02, DO.3).
 * Mark such routes @Public() as well so SessionGuard does not demand a user
 * session first.
 */
export const PlatformAdmin = () => SetMetadata(PLATFORM_ADMIN_KEY, true);
