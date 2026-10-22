import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Put,
  Query,
} from '@nestjs/common';

import { CurrentSession } from '../auth/session/session.decorators';
import type { SessionPrincipal } from '../auth/session/session.types';
import { ProfileStep1Dto } from './dto/profile-step-1.dto';
import { ProfileStep2Dto } from './dto/profile-step-2.dto';
import { ProfileStep3Dto } from './dto/profile-step-3.dto';
import { UsernameAvailableQueryDto } from './dto/username-available.query.dto';
import { ProfileService } from './profile.service';

/**
 * M2-4-05: one endpoint per profile-setup step, all behind the global
 * SessionGuard (no @Public anywhere). Every handler acts on the session's
 * own user only - there is no id in the path to tamper with.
 */
@Controller('api/profile')
export class ProfileController {
  constructor(private readonly profileService: ProfileService) {}

  /** The saved state of all three steps, for reloading the screens. */
  @Get('setup')
  setup(@CurrentSession() session: SessionPrincipal) {
    return this.profileService.getSetup(session.userId);
  }

  @Put('setup/step-1')
  @HttpCode(HttpStatus.OK)
  saveStep1(
    @CurrentSession() session: SessionPrincipal,
    @Body() dto: ProfileStep1Dto,
  ) {
    return this.profileService.saveStep1(session.userId, dto);
  }

  @Put('setup/step-2')
  @HttpCode(HttpStatus.OK)
  saveStep2(
    @CurrentSession() session: SessionPrincipal,
    @Body() dto: ProfileStep2Dto,
  ) {
    return this.profileService.saveStep2(session.userId, dto);
  }

  @Put('setup/step-3')
  @HttpCode(HttpStatus.OK)
  saveStep3(
    @CurrentSession() session: SessionPrincipal,
    @Body() dto: ProfileStep3Dto,
  ) {
    return this.profileService.saveStep3(session.userId, dto);
  }

  /** The live Available / Taken check on the step-1 username field. */
  @Get('username-available')
  usernameAvailable(
    @CurrentSession() session: SessionPrincipal,
    @Query() query: UsernameAvailableQueryDto,
  ) {
    return this.profileService.checkUsernameAvailable(
      session.userId,
      query.username,
    );
  }
}
