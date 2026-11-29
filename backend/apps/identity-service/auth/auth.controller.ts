import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Logger,
  Post,
  Req,
  Res,
} from '@nestjs/common';

import { formatDateOfBirth } from '../../../libs/common/age';
import { Request, Response } from 'express';

import { AuditService } from '../../../libs/audit/audit.service';
import { OtpService } from '../otp/otp.service';

import { AuthService } from './auth.service';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshDto } from './dto/refresh.dto';
import { RegisterDto } from './dto/register.dto';
import { ResendOtpDto } from './dto/resend-otp.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { VerifyOtpDto } from './dto/verify-otp.dto';
import { RegistrationService } from './registration/registration.service';
import { ACCOUNT_STATES } from './registration/registration.constants';
import {
  ACCESS_TOKEN_COOKIE,
  DEVICE_COOKIE,
  REFRESH_TOKEN_COOKIE,
  TRUSTED_DEVICE_COOKIE,
  clearCookie,
  parseCookies,
  serializeCookie,
} from './session/cookie.util';
import { BackgroundRequest, CurrentSession, Public } from './session/session.decorators';
import {
  SESSION_ABSOLUTE_LIFETIME_SECONDS,
  TRUSTED_DEVICE_LIFETIME_SECONDS,
} from './session/session.constants';
import { SessionExpiredException } from './session/session-expired.exception';
import { sessionCookies } from './session/session-cookies';
import { SessionService } from './session/session.service';
import { SessionEvictionNotifier } from './session/session-eviction.notifier';
import { SignInDeviceService } from './session/sign-in-device.service';
import { TrustedDeviceService } from './session/trusted-device.service';
import type { SessionPrincipal } from './session/session.types';

/** TC_AUTH_006: identical body for every failed login - never says which half. */
const GENERIC_LOGIN_ERROR = {
  statusCode: 401,
  message: 'Invalid email or password',
};

/**
 * M2-4-06 step 2: /login is the individual door. A correct organisation
 * password is told where to go instead of being let in - the mirror of the
 * 403 the organisation door gives members. A wrong password never reaches
 * this branch (it falls into GENERIC_LOGIN_ERROR above), so the 403 cannot
 * be used to discover which identifiers are organisation accounts.
 */
const MEMBER_PORTAL_ERROR = {
  statusCode: 403,
  message:
    'That looks like an organisation account, not a member account. Organisations sign in on the organisation sign-in page.',
};

@Controller('api/auth')
export class AuthController {
  private readonly logger = new Logger(AuthController.name);

  constructor(
    private readonly authService: AuthService,
    private readonly otpService: OtpService,
    private readonly registrationService: RegistrationService,
    private readonly sessionService: SessionService,
    private readonly trustedDevices: TrustedDeviceService,
    private readonly signInDevice: SignInDeviceService,
    private readonly evictions: SessionEvictionNotifier,
    private readonly audit: AuditService,
  ) {}

  @Public()
    @Post('register')
  async register(@Body() registerDto: RegisterDto, @Req() request: Request) {
    // Creates the users row, then sends the code to email + mobile (CPaaS).
    const result = await this.registrationService.register(registerDto, {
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
    @Body() loginDto: LoginDto,
    @Res({ passthrough: true }) response: Response,
    @Req() request: Request,
  ) {
    const lockStatus = await this.authService.isLoginLocked(loginDto.loginIdentifier);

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
      loginDto.loginIdentifier,
      loginDto.password,
    );

    if (!user) {
      await this.auditFailedLogin(loginDto.loginIdentifier, request);

      const attempt = await this.authService.recordFailedLogin(loginDto.loginIdentifier);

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

    // Right password, wrong portal (M2-4-06 step 2): no session, no
    // failed-login record - the same shape the organisation door gives
    // members, in reverse.
    if (user.accountType === 'organization' || user.accountType === 'institution') {
      throw new HttpException(MEMBER_PORTAL_ERROR, HttpStatus.FORBIDDEN);
    }

    await this.authService.clearFailedLogin(loginDto.loginIdentifier);

    // "Remember this device": the password was right, and this browser passed
    // the emailed code for THIS account within the last 30 days, so the code
    // is skipped. The password is never skipped, and a cookie issued to
    // another account (or an expired, revoked or forged one) falls through to
    // the code below.
    const trustedCookie = parseCookies(request.headers.cookie)[TRUSTED_DEVICE_COOKIE];
    if (await this.trustedDevices.isTrusted(user.userId, trustedCookie)) {
      // The device is recorded before the session is created, so the session
      // names the device it belongs to (M2-6-12A).
      const device = await this.signInDevice.record(user.userId, {
        deviceCookie: parseCookies(request.headers.cookie)[DEVICE_COOKIE],
        userAgent: request.headers['user-agent'],
        ipAddress: request.ip,
      });
      const tokens = await this.sessionService.createSession(
        user.userId,
        device.deviceHash,
        ...(loginDto.rememberMe === true ? [{ rememberMe: true }] : []),
      );
      // M2-6-16B: if this sign-in pushed the person past three devices, tell
      // them which session was signed out.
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

      for (const cookie of sessionCookies(tokens)) {
        response.append('Set-Cookie', cookie);
      }
      response.append('Set-Cookie', device.cookie);

      return {
        otpSent: false,
        trustedDevice: true,
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        tokenType: tokens.tokenType,
        expiresIn: tokens.expiresIn,
        user: {
          email: user.email,
          username: user.username,
          accountRole: user.accountRole,
        },
      };
    }

    // Two-step sign-in: the password proves identity, the emailed code proves
    // the holder. No session is created here - POST /api/auth/otp/verify
    // creates it exactly as it does at sign-up. The resend cooldown applies,
    // so a correct password cannot be used to spam someone's inbox.
    await this.otpService.assertResendCooldown(user.email);

    const name = user.firstName ?? undefined;
    await this.otpService.issue(user.email, name ? { name } : {});

    await this.audit.logAction({
      actorId: user.userId,
      actorType: 'user',
      action: 'login_otp_issued',
      entityType: 'user',
      entityId: user.userId,
      ipAddress: request.ip,
      userAgent: request.headers['user-agent'],
    });

    return {
      otpSent: true,
      user: {
        email: user.email,
        username: user.username,
        accountRole: user.accountRole,
      },
    };
  }

  /**
   * Best-effort audit row for a rejected sign-in. A failure to write it must
   * never change the answer to the client (still the one generic 401), so the
   * error is logged and swallowed - unlike success paths, where a missing audit
   * row fails the action.
   */
  private async auditFailedLogin(identifier: string, request: Request) {
    try {
      const actorId = await this.authService.findUserIdByIdentifier(identifier);

      await this.audit.logAction({
        actorId: actorId ?? undefined,
        actorType: 'user',
        action: 'login_failed',
        entityType: 'user',
        entityId: actorId ?? undefined,
        result: 'failure',
        ipAddress: request.ip,
        userAgent: request.headers['user-agent'],
      });
    } catch (error) {
      this.logger.error(
        `Could not audit failed login: ${(error as Error).message}`,
      );
    }
  }

  /**
   * Exchanges a refresh token for a new access + refresh pair. Public because
   * the access token is usually expired by the time this is called; the
   * refresh token is the credential. Accepts it from the JSON body (Bearer
   * clients) or the httpOnly refresh cookie (browser flow).
   */
  @Public()
  @BackgroundRequest()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Body() refreshDto: RefreshDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const fromCookie = parseCookies(request.headers.cookie)[REFRESH_TOKEN_COOKIE];
    const refreshToken = refreshDto.refreshToken || fromCookie;
    if (!refreshToken) throw new SessionExpiredException();

    // The ids are for the audit row only - they are not part of the response.
    const { userId, sessionId, ...tokens } = await this.sessionService.refresh(
      refreshToken,
    );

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

    // Refreshing rotates a credential, so it is an authentication event
    // under Master doc 9.4 and gets its own audit row.
    await this.audit.logAction({
      actorId: userId,
      actorType: 'user',
      action: 'refresh',
      entityType: 'user',
      entityId: userId,
      sessionId,
      ipAddress: request.ip,
      userAgent: request.headers['user-agent'],
    });

    return tokens;
  }

  /** Revokes the caller's session and, with it, its refresh token. */
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(
    @CurrentSession() session: SessionPrincipal,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.sessionService.revoke(session.userId, session.sessionId);

    response.append('Set-Cookie', clearCookie(ACCESS_TOKEN_COOKIE));
    response.append(
      'Set-Cookie',
      clearCookie(REFRESH_TOKEN_COOKIE, '/api/auth'),
    );

    await this.audit.logAction({
      actorId: session.userId,
      actorType: 'user',
      action: 'logout',
      entityType: 'user',
      entityId: session.userId,
      sessionId: session.sessionId,
      ipAddress: request.ip,
      userAgent: request.headers['user-agent'],
    });

    return {
      message: 'Logged out',
    };
  }

  // No OTP bucket on this route on purpose: 3/min is for *requesting* codes
  // (TC_SEC_002). Applying it here would answer the 4th wrong code with a
  // generic 429, so the "attempts remaining" 401s and the 5-wrong lockout
  // could never be reached. OtpService's lockout is the brute-force guard, and
  // RateLimitGuard.bucketFor() skips `otp/verify` for the same reason.
  //
  // Public on purpose: the person is not signed in yet - this endpoint IS the
  // sign-in (M2-4-03: a correct code activates the account and creates the
  // session in one step).
  @Public()
  @Post('otp/verify')
  async verifyOtp(
    @Body() verifyOtpDto: VerifyOtpDto,
    @Res({ passthrough: true }) response: Response,
    @Req() request: Request,
  ) {
    const result = await this.otpService.verify(
      verifyOtpDto.identifier,
      verifyOtpDto.otp,
    );

    if (result.status !== 'verified') {
      this.otpService.verifyHttpResult(result);
    }

    const account = await this.registrationService.completeEmailVerification(
      verifyOtpDto.identifier,
    );

    // The code is correct here, so the account can safely be named; it was
    // just loaded above. A missing actor means no account uses this identifier.
    await this.audit.logAction({
      actorId: account?.id,
      actorType: 'user',
      action: 'otp_verify',
      entityType: 'user',
      ipAddress: request.ip,
      userAgent: request.headers['user-agent'],
    });

    // No account, or an account that is not active (already past this step,
    // or blocked): just confirm the code. An organisation admin who just
    // proved the work-email domain is active here and is signed in like an
    // individual (M2-4-06 approves the organisation in the same step).
    if (!account || account.accountState !== ACCOUNT_STATES.ACTIVE) {
      return {
        message: 'Verification code verified',
        ...(account ? { accountState: account.accountState } : {}),
      };
    }

    // The device is recorded before the session is created, so the session
    // names the device it belongs to (M2-6-12A).
    const device = await this.signInDevice.record(account.id, {
      deviceCookie: parseCookies(request.headers.cookie)[DEVICE_COOKIE],
      userAgent: request.headers['user-agent'],
      ipAddress: request.ip,
    });
    const deviceRemembered = verifyOtpDto.rememberMe === true;
    const tokens = await this.sessionService.createSession(
      account.id,
      device.deviceHash,
      ...(deviceRemembered ? [{ rememberMe: true }] : []),
    );
    await this.evictions.notify(account.id, tokens.evictedSessionIds);

    await this.audit.logAction({
      actorId: account.id,
      actorType: 'user',
      action: 'login',
      entityType: 'user',
      entityId: account.id,
      sessionId: tokens.sessionId,
      ipAddress: request.ip,
      userAgent: request.headers['user-agent'],
    });

    // Same cookie pair as login, so the browser is authenticated immediately;
    // the JSON body keeps the same explicit fields for Bearer clients.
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

    // "Remember this device" was ticked and the code was correct: this browser
    // may skip the code for the next 30 days (the password is still asked).
    if (deviceRemembered) {
      const cookieValue = await this.trustedDevices.issue(
        account.id,
        request.headers['user-agent'],
      );
      response.append(
        'Set-Cookie',
        serializeCookie(TRUSTED_DEVICE_COOKIE, cookieValue, {
          maxAgeSeconds: TRUSTED_DEVICE_LIFETIME_SECONDS,
          path: '/api/auth',
        }),
      );
    }

    return {
      message: 'Verification code verified',
      accountState: account.accountState,
      ...(deviceRemembered ? { deviceRemembered: true } : {}),
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      tokenType: tokens.tokenType,
      expiresIn: tokens.expiresIn,
      user: { email: account.email, accountRole: account.accountRole },
    };
  }

  @Public()
    @Post('otp/resend')
  async resendOtp(
    @Body() resendOtpDto: ResendOtpDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const locked = await this.otpService.isLocked(resendOtpDto.identifier);

    if (locked) {
      response.header('Retry-After', locked.retryAfter.toString());
      throw new HttpException(
        {
          statusCode: 429,
          message: 'Too many incorrect attempts',
          retryAfter: locked.retryAfter,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    try {
      await this.otpService.assertResendCooldown(resendOtpDto.identifier);
    } catch (error) {
      if (error instanceof HttpException) {
        const body = error.getResponse() as { retryAfter?: number };
        if (body?.retryAfter) {
          response.header('Retry-After', body.retryAfter.toString());
        }
      }
      throw error;
    }

    // Greets the user by first name; an unknown email gets the neutral greeting
    // and the same response, so Resend never reveals which emails exist.
    const name = await this.authService.findFirstNameByEmail(
      resendOtpDto.identifier,
    );
    await (name
      ? this.otpService.issue(resendOtpDto.identifier, { name })
      : this.otpService.issue(resendOtpDto.identifier));

    // No actorId on purpose: resolving one here would need a lookup by
    // identifier, and Resend must answer identically whether or not the
    // account exists. The row records that a code was re-sent.
    await this.audit.logAction({
      actorType: 'user',
      action: 'otp_resend',
      entityType: 'user',
      ipAddress: request.ip,
      userAgent: request.headers['user-agent'],
    });

    return {
      message: 'Verification code sent',
    };
  }

  /**
   * M2-4-04 / TC_AUTH_016: starts password recovery. The OTP bucket gives the
   * required 3 requests a minute per identifier (TC_SEC_002), and the answer
   * is identical whether or not an account uses the identifier - the response
   * can never be used to discover which emails or usernames exist. A CPaaS
   * failure is logged and swallowed so even delivery errors cannot change the
   * answer.
   */
  @Public()
    @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  async forgotPassword(@Body() forgotPasswordDto: ForgotPasswordDto) {
    const account = await this.registrationService.findAccountForReset(
      forgotPasswordDto.identifier,
    );

    if (account) {
      try {
        await this.otpService.issue(account.email, { name: account.firstName });
      } catch (error) {
        this.logger.error(
          `Password-reset code for user ${account.id} could not be sent: ${(error as Error).message}`,
        );
      }
    }

    return {
      message: 'If an account exists, a verification code has been sent',
    };
  }

  /**
   * M2-4-04 / TC_AUTH_016: verifies the emailed code, sets the new password,
   * ends every other session and writes the audit row. An unknown identifier
   * has no code in Redis, so it fails with the same 410 as an expired code -
   * there is no separate "no such account" answer. Wrong codes keep the OTP
   * lockout (5 wrong -> 429, single-use code).
   */
  @Public()
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  async resetPassword(
    @Body() resetPasswordDto: ResetPasswordDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    // Codes are always keyed by the account's email, whatever the identifier
    // the person typed (M2-4-04).
    const email =
      await this.registrationService.emailForResetIdentifier(
        resetPasswordDto.identifier,
      );

    try {
      const result = await this.otpService.verify(
        email ?? resetPasswordDto.identifier,
        resetPasswordDto.otp,
      );

      this.otpService.verifyHttpResult(result);
    } catch (error) {
      // Wrong / expired / locked: mirror the OTP retryAfter into the header,
      // exactly as otp/resend does.
      if (error instanceof HttpException) {
        const body = error.getResponse() as { retryAfter?: number };
        if (body?.retryAfter) {
          response.header('Retry-After', body.retryAfter.toString());
        }
      }
      throw error;
    }

    // Only a verified code can exist, and only for a real account - a deleted
    // user between request and reset is the one edge that lands here.
    if (!email) {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'Unable to reset password',
        },
        HttpStatus.BAD_REQUEST,
      );
    }

    const account = await this.registrationService.completePasswordReset(
      email,
      resetPasswordDto.password,
      { ipAddress: request.ip, userAgent: request.headers['user-agent'] },
    );

    await this.sessionService.revokeAll(account.id);
    // A reset means the old password may have been known to someone else, so
    // every remembered device must prove itself with the code again.
    await this.trustedDevices.revokeAll(account.id);
    await this.authService.clearFailedLogin(resetPasswordDto.identifier);

    return {
      message: 'Password updated. Please sign in with your new password',
    };
  }

  /** Public account profile for the signed-in user (never password internals). */
  @Get('me')
  async me(@CurrentSession() session: SessionPrincipal) {
    const profile = await this.authService.findUserProfile(session.userId);

    // No row (account removed, or a session outliving its user): the session
    // itself is still valid, so answer with the bare principal as before.
    if (!profile) {
      return { userId: session.userId, sessionId: session.sessionId };
    }

    return {
      userId: session.userId,
      sessionId: session.sessionId,
      fullName: profile.fullName,
      email: profile.email,
      phone: profile.phone,
      accountRole: profile.accountRole,
      accountState: profile.accountState,
      emailVerified: profile.emailVerified,
      phoneVerified: profile.phoneVerified,
      // The verified work-email tick (display only; set by the server alone).
      verified: profile.verificationBadge,
      accountType: profile.accountType,
      // Whether this account already has a password. False for accounts that
      // sign in with Google only, so the UI offers "Set password" instead of
      // demanding a current password. The hash itself is never returned.
      hasPassword: Boolean(profile.passwordHash),
      authProvider: profile.authProvider,
      createdAt: profile.createdAt,
      // Private to the person: only their own session ever receives it.
      dateOfBirth: formatDateOfBirth(profile.dateOfBirth),
    };
  }
}

