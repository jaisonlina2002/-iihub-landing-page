import { Controller, ForbiddenException, Get, Query, Req } from '@nestjs/common';

import { FORBIDDEN_MESSAGE } from '../../identity-service/auth/rbac/rbac.constants';
import { RequireAccountTypes } from '../../identity-service/auth/rbac/rbac.decorators';
import type { AuthorizedRequest } from '../../identity-service/auth/rbac/rbac.types';
import { CurrentSession } from '../../identity-service/auth/session/session.decorators';
import type { SessionPrincipal } from '../../identity-service/auth/session/session.types';
import { PostInsightsQueryDto } from './dto/post-insights-query.dto';
import { OrgDashboardService } from './org-dashboard.service';

/**
 * Per-post insights for the organisation's own posts on the home feed ("Our
 * posts"). Same access rule as the dashboard; the account is the caller's own
 * membership, and ids of other accounts' posts are simply not answered.
 */
@Controller('api/org/post-insights')
@RequireAccountTypes('organization', 'institution')
export class OrgPostInsightsController {
  constructor(private readonly dashboard: OrgDashboardService) {}

  @Get()
  insights(
    @CurrentSession() session: SessionPrincipal,
    @Req() request: AuthorizedRequest,
    @Query() query: PostInsightsQueryDto,
  ) {
    const accountType = request.rbac?.accountType;
    if (accountType !== 'organization' && accountType !== 'institution') {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }
    return this.dashboard.postInsights(session.userId, accountType, query.ids);
  }
}
