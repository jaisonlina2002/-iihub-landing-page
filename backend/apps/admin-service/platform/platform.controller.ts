import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';

import { PlatformAdminAuthService } from '../../identity-service/auth/rbac/platform-admin-auth.service';
import { PLATFORM_ADMIN_ACCESS_COOKIE } from '../../identity-service/auth/rbac/rbac.constants';
import { PlatformAdmin } from '../../identity-service/auth/rbac/rbac.decorators';
import type { AuthorizedRequest } from '../../identity-service/auth/rbac/rbac.types';
import { clearCookie, serializeCookie } from '../../identity-service/auth/session/cookie.util';
import { Public } from '../../identity-service/auth/session/session.decorators';
import {
  ListOrganisationsQueryDto,
  OrganisationDecisionDto,
  PlatformLoginDto,
} from './dto/platform.dto';
import {
  ORG_KINDS,
  PLATFORM_COOKIE_MAX_AGE_SECONDS,
  PLATFORM_MESSAGES,
  type OrgKindParam,
} from './platform.constants';
import { PlatformService } from './platform.service';

/**
 * The platform admin's own door: sign-in and the review of organisations and
 * institutes. Platform admins are not users, so every route here is @Public()
 * (no user session) and the review routes add @PlatformAdmin(), which demands
 * the platform-audience token from the i2hub_pa cookie or a Bearer header.
 */
@Controller('api/platform')
export class PlatformController {
  constructor(
    private readonly platform: PlatformService,
    private readonly platformAuth: PlatformAdminAuthService,
  ) {}

  @Public()
    @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: PlatformLoginDto,
    @Req() request: AuthorizedRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const admin = await this.platform.validateLogin(dto.email, dto.password);
    if (!admin) {
      throw new HttpException(
        { statusCode: 401, message: PLATFORM_MESSAGES.INVALID_LOGIN },
        HttpStatus.UNAUTHORIZED,
      );
    }

    await this.platform.recordLogin(admin.id, {
      ipAddress: request.ip,
      userAgent: request.headers['user-agent'],
    });
    const accessToken = await this.platformAuth.issueAccessToken(admin.id);
    response.append(
      'Set-Cookie',
      serializeCookie(PLATFORM_ADMIN_ACCESS_COOKIE, accessToken, {
        maxAgeSeconds: PLATFORM_COOKIE_MAX_AGE_SECONDS,
      }),
    );
    return {
      accessToken,
      tokenType: 'Bearer',
      expiresIn: PLATFORM_COOKIE_MAX_AGE_SECONDS,
      admin: { email: admin.email, fullName: admin.fullName },
    };
  }

  @Public()
  @PlatformAdmin()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  logout(@Res({ passthrough: true }) response: Response) {
    response.append('Set-Cookie', clearCookie(PLATFORM_ADMIN_ACCESS_COOKIE));
  }

  @Public()
  @PlatformAdmin()
  @Get('organisations')
  list(@Query() query: ListOrganisationsQueryDto) {
    return this.platform.list(query);
  }

  @Public()
  @PlatformAdmin()
  @Post('organisations/:kind/:id/decision')
  @HttpCode(HttpStatus.OK)
  decide(
    @Param('kind') kind: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: OrganisationDecisionDto,
    @Req() request: AuthorizedRequest,
  ) {
    if (!(ORG_KINDS as readonly string[]).includes(kind)) {
      throw new NotFoundException(PLATFORM_MESSAGES.NOT_FOUND);
    }
    return this.platform.decide(
      request.platformAdmin!.adminId,
      kind as OrgKindParam,
      id,
      dto,
      { ipAddress: request.ip, userAgent: request.headers['user-agent'] },
    );
  }
}
