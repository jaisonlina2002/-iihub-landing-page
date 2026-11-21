import { Controller, ForbiddenException, Get, Query, Req } from '@nestjs/common';

import { FORBIDDEN_MESSAGE } from '../../identity-service/auth/rbac/rbac.constants';
import { RequireAccountTypes } from '../../identity-service/auth/rbac/rbac.decorators';
import type { AuthorizedRequest } from '../../identity-service/auth/rbac/rbac.types';
import { CurrentSession } from '../../identity-service/auth/session/session.decorators';
import type { SessionPrincipal } from '../../identity-service/auth/session/session.types';
import { NoParamsQueryDto } from '../../feed-service/posts/dto/no-params-query.dto';
import { OrgDashboardService } from './org-dashboard.service';

/**
 * The organisation's verification status and history. Read-only: only the
 * platform team's decision routes (/api/platform/*) change the status.
 * Same access rule as /api/org/profile; no identifier is accepted.
 */
@Controller('api/org/verification')
@RequireAccountTypes('organization', 'institution')
export class OrgVerificationController {
  constructor(private readonly dashboard: OrgDashboardService) {}

  @Get()
  verification(
    @CurrentSession() session: SessionPrincipal,
    @Req() request: AuthorizedRequest,
    @Query() _query: NoParamsQueryDto,
  ) {
    const accountType = request.rbac?.accountType;
    if (accountType !== 'organization' && accountType !== 'institution') {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }
    return this.dashboard.verification(session.userId, accountType);
  }
}
