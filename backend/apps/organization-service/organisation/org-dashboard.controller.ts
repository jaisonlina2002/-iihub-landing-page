import { Controller, ForbiddenException, Get, Query, Req } from '@nestjs/common';

import { FORBIDDEN_MESSAGE } from '../../identity-service/auth/rbac/rbac.constants';
import { RequireAccountTypes } from '../../identity-service/auth/rbac/rbac.decorators';
import type { AuthorizedRequest } from '../../identity-service/auth/rbac/rbac.types';
import { CurrentSession } from '../../identity-service/auth/session/session.decorators';
import type { SessionPrincipal } from '../../identity-service/auth/session/session.types';
import { NoParamsQueryDto } from '../../feed-service/posts/dto/no-params-query.dto';
import { OrgDashboardService } from './org-dashboard.service';

/**
 * The organisation dashboard's figures. Same access rule as /api/org/profile:
 * a session and an active organisation or institution account (RbacGuard).
 * It takes no identifier - the account is the caller's own membership - so
 * there is nothing to point at another organisation.
 */
@Controller('api/org/dashboard')
@RequireAccountTypes('organization', 'institution')
export class OrgDashboardController {
  constructor(private readonly dashboard: OrgDashboardService) {}

  @Get()
  summary(
    @CurrentSession() session: SessionPrincipal,
    @Req() request: AuthorizedRequest,
    @Query() _query: NoParamsQueryDto,
  ) {
    const accountType = request.rbac?.accountType;
    // RbacGuard has already required one of these two; anything else here
    // would mean the guard did not run, and refusing is the only safe answer.
    if (accountType !== 'organization' && accountType !== 'institution') {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }
    return this.dashboard.summary(session.userId, accountType);
  }
}
