import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';

import { RequireAccountTypes } from '../../identity-service/auth/rbac/rbac.decorators';
import { CurrentSession } from '../../identity-service/auth/session/session.decorators';
import type { SessionPrincipal } from '../../identity-service/auth/session/session.types';
import type { AuthorizedRequest } from '../../identity-service/auth/rbac/rbac.types';
import { ApplicationsService } from './applications.service';
import { CreateApplicationDto, SetApplicationStatusDto } from './dto/applications.dto';

/**
 * Applications between individuals and entity posts. Individuals apply and
 * see their own sent applications plus withdraw their own. The organisation /
 * institution the post belongs to reads them (its active admin only), sets
 * shortlisted or rejected, and downloads the applicant's live resume for
 * review. Withdrawn applications never leave the applicant's view except that
 * they disappear from the receiving list by design.
 */
@Controller('api/applications')
export class ApplicationsController {
  constructor(private readonly applications: ApplicationsService) {}

  private accountType(request: AuthorizedRequest): string | undefined {
    return request.rbac?.accountType;
  }

  /* ------------------------------------------------------------ individuals */

  @Post()
  @RequireAccountTypes('individual')
  @HttpCode(HttpStatus.CREATED)
  create(@CurrentSession() session: SessionPrincipal, @Req() request: AuthorizedRequest, @Body() dto: CreateApplicationDto) {
    void this.accountType(request);
    return this.applications.create(session.userId, dto);
  }

  /** One post's state for the signed-in individual (what the detail page renders). */
  @Get('state')
  @RequireAccountTypes('individual')
  state(
    @CurrentSession() session: SessionPrincipal,
    @Req() request: AuthorizedRequest,
    @Query('postId', ParseUUIDPipe) postId: string,
  ) {
    return this.applications.state(session.userId, this.accountType(request), postId);
  }

  /** The signed-in individual's applications, newest first. */
  @Get('sent')
  @RequireAccountTypes('individual')
  sent(@CurrentSession() session: SessionPrincipal) {
    return this.applications.sent(session.userId);
  }

  @Post(':id/withdraw')
  @RequireAccountTypes('individual')
  @HttpCode(HttpStatus.OK)
  withdraw(@CurrentSession() session: SessionPrincipal, @Param('id', ParseUUIDPipe) id: string) {
    return this.applications.withdraw(session.userId, id);
  }

  /* ------------------------------------------------------------- entities */

  /** The receiving organisation's / institution's applications, newest first. */
  @Get('received')
  @RequireAccountTypes('organization', 'institution')
  received(@CurrentSession() session: SessionPrincipal) {
    return this.applications.received(session.userId);
  }

  @Patch(':id')
  @RequireAccountTypes('organization', 'institution')
  setStatus(
    @CurrentSession() session: SessionPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetApplicationStatusDto,
  ) {
    return this.applications.setStatus(session.userId, id, dto);
  }

  /** The applicant's live profile resume, as a download. Active admins only; 404 otherwise. */
  @Get(':id/resume')
  @RequireAccountTypes('organization', 'institution')
  async resume(
    @CurrentSession() session: SessionPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() response: Response,
  ) {
    const resume = await this.applications.resumeFor(session.userId, id);
    response
      .set({
        'Content-Type': resume.contentType,
        'Content-Length': String(resume.sizeBytes),
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(resume.fileName)}`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
      })
      .end(Buffer.from(resume.content));
  }
}
