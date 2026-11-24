import { Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Query, Req } from '@nestjs/common';
import type { Request } from 'express';

import { RequireAccountTypes } from '../../identity-service/auth/rbac/rbac.decorators';
import { CurrentSession } from '../../identity-service/auth/session/session.decorators';
import type { SessionPrincipal } from '../../identity-service/auth/session/session.types';
import { AffiliationsService } from './affiliations.service';
import { PeopleQueryDto } from './dto/affiliations.dto';

/** The page admin's view of everyone linked to their page, and removal. */
@Controller('api/org/people')
@RequireAccountTypes('organization', 'institution')
export class OrgPeopleController {
  constructor(private readonly affiliations: AffiliationsService) {}

  @Get()
  list(@CurrentSession() session: SessionPrincipal, @Query() query: PeopleQueryDto) {
    return this.affiliations.adminList(session.userId, query);
  }

  @Delete(':userId')
  @HttpCode(HttpStatus.OK)
  remove(
    @CurrentSession() session: SessionPrincipal,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Req() request: Request,
  ) {
    return this.affiliations.adminRemove(session.userId, userId, {
      ipAddress: request.ip,
      userAgent: request.headers['user-agent'],
    });
  }
}
