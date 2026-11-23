import { Body, Controller, Delete, Get, HttpCode, HttpStatus, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req } from '@nestjs/common';
import type { Request } from 'express';

import { CurrentSession } from '../auth/session/session.decorators';
import { TrustedDeviceService } from '../auth/session/trusted-device.service';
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
 *   GET  /api/account/trusted-devices     the devices you remembered
 *   DELETE /api/account/trusted-devices/:id  forget one of them
 *   DELETE /api/account/trusted-devices      forget all of them
 *   GET  /api/account/suggest?q=           platform members matching q, for the
 *                                          create form's team-member typeahead
 */
@Controller('api/account')
export class AccountController {
  constructor(
    private readonly account: AccountService,
    private readonly deletion: AccountDeletionService,
    private readonly loginActivity: LoginActivityService,
    private readonly trustedDevices: TrustedDeviceService,
  ) {}

  private context(session: SessionPrincipal, request: Request): RequestContext {
    return {
      sessionId: session.sessionId,
      ipAddress: request.ip,
      userAgent: request.headers['user-agent'],
    };
  }

  /** Typeahead data only: name, handle, picture and affiliation of matching members. */
  @Get('suggest')
  suggest(@CurrentSession() session: SessionPrincipal, @Query('q') q?: string) {
    return this.account.suggest(session.userId, q ?? '');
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

  /**
   * The devices this person remembered ("Don't ask for a code for 30 days"),
   * newest first (M2-6-18B).
   */
  @Get('trusted-devices')
  async listTrustedDevices(@CurrentSession() session: SessionPrincipal) {
    const devices = await this.trustedDevices.listTrusted(session.userId);
    return {
      devices: devices.map((device) => ({
        ...device,
        trustedAt: device.trustedAt ? device.trustedAt.toISOString() : null,
      })),
    };
  }

  /** Forgets one remembered device. */
  @Delete('trusted-devices/:id')
  @HttpCode(HttpStatus.OK)
  async forgetTrustedDevice(
    @CurrentSession() session: SessionPrincipal,
    @Param('id') id: string,
  ) {
    const forgotten = await this.trustedDevices.revokeTrusted(session.userId, id);
    if (!forgotten) throw new NotFoundException('That remembered device was not found.');
    return { message: 'Device forgotten.' };
  }

  /** Forgets every remembered device. */
  @Delete('trusted-devices')
  @HttpCode(HttpStatus.OK)
  async forgetTrustedDevices(@CurrentSession() session: SessionPrincipal) {
    const forgotten = await this.trustedDevices.revokeAll(session.userId);
    return { message: 'Trusted devices forgotten.', forgotten };
  }
}
