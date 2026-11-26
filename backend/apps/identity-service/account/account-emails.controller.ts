import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import type { Request } from 'express';

import { CurrentSession } from '../auth/session/session.decorators';
import type { SessionPrincipal } from '../auth/session/session.types';
import { type EmailContext, UserEmailsService } from '../emails/user-emails.service';
import { AccountService } from './account.service';
import { AddEmailDto, MakePrimaryEmailDto, VerifyEmailDto } from './dto/account-emails.dto';

/**
 * Settings -> Emails: the signed-in person's own email addresses. Every route
 * needs a live session (global SessionGuard), is counted against that user's
 * rate-limit bucket, and only ever acts on that user's rows.
 *
 *   GET    /api/account/emails               the addresses, and whether the person has the tick
 *   POST   /api/account/emails               add a secondary address; a code is sent to it
 *   POST   /api/account/emails/:id/resend    send a new code
 *   POST   /api/account/emails/:id/verify    enter the code; a work address earns the tick
 *   POST   /api/account/emails/:id/primary   make it the sign-in email (password re-asked)
 *   DELETE /api/account/emails/:id           remove a secondary address
 */
@Controller('api/account/emails')
export class AccountEmailsController {
  constructor(
    private readonly emails: UserEmailsService,
    private readonly account: AccountService,
  ) {}

  private context(session: SessionPrincipal, request: Request): EmailContext {
    return { sessionId: session.sessionId, ipAddress: request.ip, userAgent: request.headers['user-agent'] };
  }

  @Get()
  list(@CurrentSession() session: SessionPrincipal) {
    return this.emails.list(session.userId);
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  add(@CurrentSession() session: SessionPrincipal, @Body() dto: AddEmailDto, @Req() request: Request) {
    return this.emails.add(session.userId, dto.email, this.context(session, request));
  }

  @Post(':id/resend')
  @HttpCode(HttpStatus.OK)
  resend(@CurrentSession() session: SessionPrincipal, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.emails.resend(session.userId, id);
  }

  @Post(':id/verify')
  @HttpCode(HttpStatus.OK)
  verify(
    @CurrentSession() session: SessionPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: VerifyEmailDto,
    @Req() request: Request,
  ) {
    return this.emails.verify(session.userId, id, dto.code, this.context(session, request));
  }

  @Post(':id/primary')
  @HttpCode(HttpStatus.OK)
  async makePrimary(
    @CurrentSession() session: SessionPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: MakePrimaryEmailDto,
    @Req() request: Request,
  ) {
    await this.account.confirmPassword(session.userId, dto.password);
    return this.emails.makePrimary(session.userId, id, this.context(session, request));
  }

  @Delete(':id')
  remove(
    @CurrentSession() session: SessionPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() request: Request,
  ) {
    return this.emails.remove(session.userId, id, this.context(session, request));
  }
}
