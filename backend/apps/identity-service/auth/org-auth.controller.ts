import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { Request, Response } from 'express';

import { AuditService } from '../../../libs/audit/audit.service';

import { AuthService } from './auth.service';
import { OrgLoginDto } from './dto/org-login.dto';
import { OrgDomainStatusQueryDto } from './dto/org-domain-status.query.dto';
import { OrgRegisterDto } from './dto/org-register.dto';
import { ORG_MESSAGES } from './registration/org-registration.constants';
import { OrgRegistrationService } from './registration/org-registration.service';
import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
  serializeCookie,
  parseCookies,
  DEVICE_COOKIE,
} from './session/cookie.util';
import { SESSION_ABSOLUTE_LIFETIME_SECONDS } from './session/session.constants';
import { Public } from './session/session.decorators';
import { SessionService } from './session/session.service';
import { SessionEvictionNotifier } from './session/session-eviction.notifier';
import { SignInDeviceService } from './session/sign-in-device.service';

/** TC_AUTH_006: identical body for every failed login - never says which half. */
const GENERIC_LOGIN_ERROR = {
  statusCode: 401,
  message: 'Invalid email or password',
};

/**
 * M2-4-06: the organisation door - organisations AND institutes (M2-5-02).
 * Separate from /api/auth/login so the web client can tell "wrong password" from "this is a member account": a correct
 * password for a non-organisation account is answered 403 and no session is
 * created. The 403 only follows a correct password, so it cannot be used to
 * find out which emails belong to members.
 */
@Controller('api/auth/org')
export class OrgAuthController {
  constructor(
    private readonly orgRegistration: OrgRegistrationService,
    private readonly authService: AuthService,
    private readonly sessionService: SessionService,
    private readonly signInDevice: SignInDeviceService,
    private readonly evictions: SessionEvictionNotifier,
    private readonly audit: AuditService,
  ) {}

  @Public()
    @Post('register')
  async register(@Body() dto: OrgRegisterDto, @Req() request: Request) {
    const result = await this.orgRegistration.register(dto, {
      ipAddress: request.ip,
      userAgent: request.headers['user-agent'],
    });

    return result.verification === 'sent'
      ? { message: 'Verification code sent', verification: 'sent' }
      : {
          message:
            'Account created, but the verification code could not be sent. Please use Resend.',
          verification: 'failed',
        };
  }

  @Public()
    @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() loginDto: OrgLoginDto,
    @Res({ passthrough: true }) response: Response,
    @Req() request: Request,
  ) {
    const identifier = loginDto.loginIdentifier;

    const lockStatus = await this.authService.isLoginLocked(identifier);
    if (lockStatus.locked) {
      response.header('Retry-After', lockStatus.retryAfter.toString());
      throw new HttpException(
        {
          statusCode: 429,
          message: 'Too many failed login attempts',
          retryAfter: lockStatus.retryAfter,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const user = await this.authService.validateCredentials(
      identifier,
      loginDto.password,
    );
    // A wrong password, an unverified account and an organisation that is not
    // approved all look the same from outside.
    const kind = user ? await this.orgRegistration.loginKind(user.userId) : null;

    if (!user || kind === 'not-approved') {
      const attempt = await this.authService.recordFailedLogin(identifier);
      if (attempt.locked) {
        response.header('Retry-After', attempt.retryAfter.toString());
        throw new HttpException(
          {
            statusCode: 429,
            message: 'Too many failed login attempts',
            retryAfter: attempt.retryAfter,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      throw new HttpException(GENERIC_LOGIN_ERROR, HttpStatus.UNAUTHORIZED);
    }

    if (kind !== 'organization' && kind !== 'institution') {
      // Right password, wrong portal: tell them where to go, sign nobody in.
      throw new HttpException(
        { statusCode: 403, message: ORG_MESSAGES.WRONG_PORTAL },
        HttpStatus.FORBIDDEN,
      );
    }

    await this.authService.clearFailedLogin(identifier);
    // The device is recorded before the session is created, so the session
    // names the device it belongs to (M2-6-12A).
    const device = await this.signInDevice.record(user.userId, {
      deviceCookie: parseCookies(request.headers.cookie)[DEVICE_COOKIE],
      userAgent: request.headers['user-agent'],
      ipAddress: request.ip,
    });
    const tokens = await this.sessionService.createSession(user.userId, device.deviceHash);
    // M2-6-16B: tell the person if this sign-in signed another session out.
    await this.evictions.notify(user.userId, tokens.evictedSessionIds);

    await this.audit.logAction({
      actorId: user.userId,
      actorType: 'user',
      action: 'login',
      entityType: 'user',
      entityId: user.userId,
      sessionId: tokens.sessionId,
      ipAddress: request.ip,
      userAgent: request.headers['user-agent'],
    });

    response.append(
      'Set-Cookie',
      serializeCookie(ACCESS_TOKEN_COOKIE, tokens.accessToken, {
        maxAgeSeconds: tokens.expiresIn,
      }),
    );
    response.append(
      'Set-Cookie',
      serializeCookie(REFRESH_TOKEN_COOKIE, tokens.refreshToken, {
        maxAgeSeconds: SESSION_ABSOLUTE_LIFETIME_SECONDS,
        path: '/api/auth',
      }),
    );
    response.append('Set-Cookie', device.cookie);

    return {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      tokenType: tokens.tokenType,
      expiresIn: tokens.expiresIn,
      user: { email: user.email, username: user.username, accountType: kind },
    };
  }

  /**
   * Early warning while the admin types the address; the register call's 409
   * stays the authority. Answers a single boolean and nothing about who owns
   * the domain.
   */
  @Public()
    @Get('domain-status')
  async domainStatus(@Query() query: OrgDomainStatusQueryDto) {
    return { registered: await this.orgRegistration.isDomainTaken(query.domain) };
  }
}
