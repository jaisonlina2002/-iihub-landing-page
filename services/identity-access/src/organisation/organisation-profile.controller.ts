import { Body, Controller, Get, HttpCode, HttpStatus, Put } from '@nestjs/common';

import { RequireAccountTypes } from '../auth/rbac/rbac.decorators';
import { CurrentSession } from '../auth/session/session.decorators';
import type { SessionPrincipal } from '../auth/session/session.types';
import { OrganisationProfileDto } from './dto/organisation-profile.dto';
import { OrganisationProfileService } from './organisation-profile.service';

/**
 * Profile setup for the organisation or institute the admin runs. Needs a
 * session and an organisation / institution account (RbacGuard also requires
 * it to be active), and acts only on the caller's own membership.
 */
@Controller('api/org/profile')
@RequireAccountTypes('organization', 'institution')
export class OrganisationProfileController {
  constructor(private readonly profiles: OrganisationProfileService) {}

  @Get()
  get(@CurrentSession() session: SessionPrincipal) {
    return this.profiles.get(session.userId);
  }

  @Put()
  @HttpCode(HttpStatus.OK)
  save(
    @CurrentSession() session: SessionPrincipal,
    @Body() dto: OrganisationProfileDto,
  ) {
    return this.profiles.update(session.userId, dto);
  }
}
