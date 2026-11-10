import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put, Req } from '@nestjs/common';
import type { Request } from 'express';

import { CurrentSession } from '../auth/session/session.decorators';
import type { SessionPrincipal } from '../auth/session/session.types';
import { AccountDeletionService } from './account-deletion.service';
import { AccountService, type RequestContext } from './account.service';
import {
  ChangePasswordDto,
  DeleteAccountDto,
  SendContactCodeDto,
  UpdateDateOfBirthDto,
  UpdateNameDto,
  VerifyContactDto,
} from './dto/account.dto';
import { LoginActivityService } from './login-activity.service';

/**
 * The signed-in person's own sign-in details. Every route needs a live session
 * (global SessionGuard) and only ever acts on that session's user.
 *
 *   PATCH /api/account/name              change the name on the account
 *   POST /api/account/password            change the password (current one required)
 *   POST /api/account/contact/send-code   verify, or start changing, the email or mobile
 *   POST /api/account/contact/verify      enter the code to finish
 *   GET  /api/account/sessions            where you are signed in
 *   DELETE /api/account/sessions/:id      end one session
 *   DELETE /api/account/sessions          end every other session
 *   GET  /api/account/login-activity      recent sign-ins
 */
@Controller('api/account')
export class AccountController {
  constructor(
    private readonly account: AccountService,
    private readonly deletion: AccountDeletionService,
    private readonly loginActivity: LoginActivityService,
  ) {}

  private context(session: SessionPrincipal, request: Request): RequestContext {
    return {
      sessionId: session.sessionId,
      ipAddress: request.ip,
      userAgent: request.headers['user-agent'],
    };
  }

  @Patch('name')
  updateName(
    @CurrentSession() session: SessionPrincipal,
    @Body() dto: UpdateNameDto,
    @Req() request: Request,
  ) {
    return this.account.updateName(session.userId, dto, this.context(session, request));
  }

  @Put('date-of-birth')
  updateDateOfBirth(
    @CurrentSession() session: SessionPrincipal,
    @Body() dto: UpdateDateOfBirthDto,
    @Req() request: Request,
  ) {
    return this.account.updateDateOfBirth(session.userId, dto, this.context(session, request));
  }

  /** Erases the caller's own account (DPDP Act s.12). Needs the word DELETE, and the password if there is one. */
  @Post('delete')
  @HttpCode(HttpStatus.OK)
  deleteAccount(
    @CurrentSession() session: SessionPrincipal,
    @Body() dto: DeleteAccountDto,
    @Req() request: Request,
  ) {
    return this.deletion.deleteAccount(session.userId, dto, this.context(session, request));
  }

  @Post('password')
  @HttpCode(HttpStatus.OK)
  changePassword(
    @CurrentSession() session: SessionPrincipal,
    @Body() dto: ChangePasswordDto,
    @Req() request: Request,
  ) {
    return this.account.changePassword(session.userId, dto, this.context(session, request));
  }

  @Post('contact/send-code')
  @HttpCode(HttpStatus.OK)
  sendContactCode(
    @CurrentSession() session: SessionPrincipal,
    @Body() dto: SendContactCodeDto,
    @Req() request: Request,
  ) {
    return this.account.sendContactCode(session.userId, dto, this.context(session, request));
  }

  @Post('contact/verify')
  @HttpCode(HttpStatus.OK)
  verifyContact(
    @CurrentSession() session: SessionPrincipal,
    @Body() dto: VerifyContactDto,
    @Req() request: Request,
  ) {
    return this.account.verifyContact(session.userId, dto, this.context(session, request));
  }

  /**
   * Where the person is signed in (M2-6-12A). The network is masked and the
   * session making the request is marked, so it is obvious which is this one.
   */
  @Get('sessions')
  sessions(@CurrentSession() session: SessionPrincipal) {
    return this.loginActivity.listSessions(session.userId, session.sessionId);
  }

  /** Ends one session. Its token stops working at once (TC_LOGIN_002). */
  @Delete('sessions/:id')
  @HttpCode(HttpStatus.OK)
  async signOutSession(
    @CurrentSession() session: SessionPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    await this.loginActivity.signOutSession(session.userId, id, session.sessionId);
    return { message: 'Session signed out.' };
  }

  /** Ends every session except the one making the request. */
  @Delete('sessions')
  @HttpCode(HttpStatus.OK)
  async signOutOtherSessions(@CurrentSession() session: SessionPrincipal) {
    const revoked = await this.loginActivity.signOutOtherSessions(session.userId, session.sessionId);
    return { message: 'Other sessions signed out.', revoked };
  }

  /** Recent sign-ins, newest first, failures included (TC_LOGIN_003). */
  @Get('login-activity')
  recentSignIns(@CurrentSession() session: SessionPrincipal) {
    return this.loginActivity.listSignIns(session.userId);
  }
}
