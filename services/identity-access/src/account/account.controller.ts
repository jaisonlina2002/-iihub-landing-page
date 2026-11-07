import { Body, Controller, HttpCode, HttpStatus, Patch, Post, Put, Req } from '@nestjs/common';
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

/**
 * The signed-in person's own sign-in details. Every route needs a live session
 * (global SessionGuard) and only ever acts on that session's user.
 *
 *   PATCH /api/account/name              change the name on the account
 *   POST /api/account/password            change the password (current one required)
 *   POST /api/account/contact/send-code   verify, or start changing, the email or mobile
 *   POST /api/account/contact/verify      enter the code to finish
 */
@Controller('api/account')
export class AccountController {
  constructor(
    private readonly account: AccountService,
    private readonly deletion: AccountDeletionService,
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
}
