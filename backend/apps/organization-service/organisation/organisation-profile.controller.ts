import { Body, Controller, Get, HttpCode, HttpStatus, Put } from '@nestjs/common';

import { RequireAccountTypes } from '../../identity-service/auth/rbac/rbac.decorators';
import { CurrentSession } from '../../identity-service/auth/session/session.decorators';
import type { SessionPrincipal } from '../../identity-service/auth/session/session.types';
import { OrganisationCoverDto, OrganisationLogoDto } from './dto/organisation-image.dto';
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

  /** Sets (or clears, with null) the logo shown on the page. */
  @Put('logo')
  @HttpCode(HttpStatus.OK)
  setLogo(
    @CurrentSession() session: SessionPrincipal,
    @Body() dto: OrganisationLogoDto,
  ) {
    return this.profiles.setImage(session.userId, 'logoUrl', dto.image ?? null);
  }

  /** Sets (or clears, with null) the cover banner shown on the page. */
  @Put('cover')
  @HttpCode(HttpStatus.OK)
  setCover(
    @CurrentSession() session: SessionPrincipal,
    @Body() dto: OrganisationCoverDto,
  ) {
    return this.profiles.setImage(session.userId, 'coverUrl', dto.image ?? null);
  }
}
