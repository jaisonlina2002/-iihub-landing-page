import type { Request } from 'express';

/**
 * The only thing permissions are decided from: users.account_type (M2-4-02,
 * DO.1). The account_role personas never appear here by design.
 */
export type AccountType = 'individual' | 'organization' | 'institution';

/** Loaded from the users row by RbacGuard; not trusted from the token. */
export interface AccountContext {
  accountType: AccountType;
  accountState: string;
}

/**
 * Resolved for the current request and handed to handlers on
 * request.rbac. The organisation/institution ids come from the caller's own
 * memberships keyed by the session (never from body, query or params).
 */
export interface AuthorizationScope extends AccountContext {
  orgId?: string;
  institutionId?: string;
}

/** Set on request.platformAdmin for routes behind @PlatformAdmin(). */
export interface PlatformAdminPrincipal {
  adminId: string;
}

export interface AuthorizedRequest extends Request {
  auth?: { userId: string; sessionId: string };
  rbac?: AuthorizationScope;
  platformAdmin?: PlatformAdminPrincipal;
}
