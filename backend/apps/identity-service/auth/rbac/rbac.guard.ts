import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { httpRequestOf } from '../../../../libs/common/http-request.util';
import { AUTH_REQUIRED_MESSAGE, FORBIDDEN_MESSAGE } from './rbac.constants';
import {
  INSTITUTION_ADMIN_KEY,
  ORG_ADMIN_KEY,
  PLATFORM_ADMIN_KEY,
  REQUIRE_ACCOUNT_TYPES_KEY,
} from './rbac.decorators';
import { PlatformAdminAuthService } from './platform-admin-auth.service';
import { RbacService } from './rbac.service';
import type {
  AccountType,
  AuthorizedRequest,
  AuthorizationScope,
} from './rbac.types';

/** Request keys that carry a target organisation/institution id. */
const ORG_ID_KEYS = ['orgId', 'organizationId'];
const INSTITUTION_ID_KEYS = ['institutionId'];

/**
 * Global guard registered after SessionGuard (M2-4-02). SessionGuard answers
 * "is anyone signed in?"; this guard answers "is this account allowed to call
 * this route, and as which organisation?".
 *
 * Decisions read users.account_type and the membership rows fresh from the
 * database - never account_role personas, never an identifier from the
 * request. Routes without RBAC metadata return immediately, so plain session
 * routes cost no extra query.
 *
 * Status codes (DO.4): 401 when there is no usable credential, 403 when the
 * caller is signed in but not allowed, otherwise the handler runs.
 */
@Injectable()
export class RbacGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly rbac: RbacService,
    private readonly platformAuth: PlatformAdminAuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const handler = context.getHandler();
    const klass = context.getClass();
    const keys = [handler, klass];

    const platformAdmin = this.reflector.getAllAndOverride<boolean>(
      PLATFORM_ADMIN_KEY,
      keys,
    );
    if (platformAdmin) {
      const request = httpRequestOf<AuthorizedRequest>(context);
      request.platformAdmin = await this.platformAuth.verify(request);
      return true;
    }

    const requiredTypes =
      this.reflector.getAllAndOverride<AccountType[]>(
        REQUIRE_ACCOUNT_TYPES_KEY,
        keys,
      ) ?? [];
    const orgAdmin = this.reflector.getAllAndOverride<boolean>(ORG_ADMIN_KEY, keys);
    const institutionAdmin = this.reflector.getAllAndOverride<boolean>(
      INSTITUTION_ADMIN_KEY,
      keys,
    );

    if (!orgAdmin && !institutionAdmin && requiredTypes.length === 0) {
      return true;
    }

    const request = httpRequestOf<AuthorizedRequest>(context);
    if (!request.auth) throw new UnauthorizedException(AUTH_REQUIRED_MESSAGE);

    const account = await this.rbac.loadAccount(request.auth.userId);
    if (!account) throw new UnauthorizedException(AUTH_REQUIRED_MESSAGE);

    if (
      requiredTypes.length > 0 &&
      !requiredTypes.includes(account.accountType)
    ) {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }

    // Organisation and institution access exists only on a fully approved
    // account (TC_AUTH_004: org actions 403 while pending_approval) - and
    // then grants full access with no intermediate tier (DO.2).
    const targetsOrganisation =
      orgAdmin ||
      institutionAdmin ||
      requiredTypes.some((type) => type !== 'individual');
    if (
      targetsOrganisation &&
      account.accountType !== 'individual' &&
      account.accountState !== 'active'
    ) {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }

    const scope: AuthorizationScope = {
      accountType: account.accountType,
      accountState: account.accountState,
    };

    if (orgAdmin) {
      if (account.accountType !== 'organization') {
        throw new ForbiddenException(FORBIDDEN_MESSAGE);
      }
      const membership = await this.rbac.findActiveOrgAdmin(
        request.auth.userId,
      );
      if (!membership) throw new ForbiddenException(FORBIDDEN_MESSAGE);
      scope.orgId = membership.orgId;
    }

    if (institutionAdmin) {
      if (account.accountType !== 'institution') {
        throw new ForbiddenException(FORBIDDEN_MESSAGE);
      }
      const membership = await this.rbac.findActiveInstitutionAdmin(
        request.auth.userId,
      );
      if (!membership) throw new ForbiddenException(FORBIDDEN_MESSAGE);
      scope.institutionId = membership.institutionId;
    }

    if (scope.orgId) this.assertScopeMatches(request, ORG_ID_KEYS, scope.orgId);
    if (scope.institutionId) {
      this.assertScopeMatches(request, INSTITUTION_ID_KEYS, scope.institutionId);
    }

    request.rbac = scope;
    return true;
  }

  /**
   * A body, query or param naming a different organisation (or institution)
   * than the one resolved from the session is refused outright: handlers only
   * ever see request.rbac, so organisation A can never act on organisation B
   * (DO.2 - resolved from the session, never from the request body).
   */
  private assertScopeMatches(
    request: AuthorizedRequest,
    keys: string[],
    resolvedId: string,
  ): void {
    const sources = [request.params, request.query, request.body];
    for (const source of sources) {
      if (!source || typeof source !== 'object') continue;
      for (const key of keys) {
        const value = (source as Record<string, unknown>)[key];
        if (typeof value === 'string' && value !== resolvedId) {
          throw new ForbiddenException(FORBIDDEN_MESSAGE);
        }
      }
    }
  }
}
