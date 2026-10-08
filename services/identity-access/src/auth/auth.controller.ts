import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';

import { Response } from 'express';

import { OtpService } from '../otp/otp.service';
import { RateLimitGuard } from '../rate-limit/rate-limit.guard';

import { AuthService } from './auth.service';
import { CallbackDto } from './dto/callback.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshDto } from './dto/refresh.dto';
import { RegisterDto } from './dto/register.dto';
import { ResendOtpDto } from './dto/resend-otp.dto';
import { VerifyOtpDto } from './dto/verify-otp.dto';
import { CurrentSession, Public } from './session/session.decorators';
import { SessionService } from './session/session.service';
import type { SessionPrincipal } from './session/session.types';

@Controller('api/auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly otpService: OtpService,
    private readonly sessionService: SessionService,
  ) {}

  @Public()
  @UseGuards(RateLimitGuard)
  @Post('register')
  async register(@Body() registerDto: RegisterDto) {
    // User-row provisioning lands in M2-3-09; issuing the OTP here lets the
    // M2-3-05 DONE WHEN (signup issues an OTP through CPaaS) be proven now.
    await this.otpService.issue(registerDto.email);

    return {
      message: 'Verification code sent',
    };
  }

  @Public()
  @UseGuards(RateLimitGuard)
@Post('login')
async login(
  @Body() loginDto: LoginDto,
  @Res({ passthrough: true }) response: Response,
) {
  const lockStatus = await this.authService.isLoginLocked(loginDto.email);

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

  await this.authService.recordFailedLogin(loginDto.email);

  return {
    message: 'Login endpoint stub',
  };
}

  /**
   * Exchanges a refresh token for a new access + refresh pair. Public because
   * the access token is usually expired by the time this is called; the
   * refresh token is the credential.
   */
  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  refresh(@Body() refreshDto: RefreshDto) {
    return this.sessionService.refresh(refreshDto.refreshToken);
  }

  /** Revokes the caller's session and, with it, its refresh token. */
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(@CurrentSession() session: SessionPrincipal) {
    await this.sessionService.revoke(session.userId, session.sessionId);
    return {
      message: 'Logged out',
    };
  }

  @Public()
  @UseGuards(RateLimitGuard)
  @Post('otp/verify')
  async verifyOtp(@Body() verifyOtpDto: VerifyOtpDto) {
    const result = await this.otpService.verify(
      verifyOtpDto.identifier,
      verifyOtpDto.otp,
    );

    if (result.status !== 'verified') {
      this.otpService.verifyHttpResult(result);
    }

    return {
      message: 'Verification code verified',
    };
  }

  @Public()
  @UseGuards(RateLimitGuard)
  @Post('otp/resend')
  async resendOtp(
    @Body() resendOtpDto: ResendOtpDto,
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

    await this.otpService.issue(resendOtpDto.identifier);

    return {
      message: 'Verification code sent',
    };
  }

  @Get('me')
  me(@CurrentSession() session: SessionPrincipal) {
    return session;
  }

  @Public()
  @Get('callback')
  callback(@Query() _callbackDto: CallbackDto) {
    return {
      message: 'OAuth callback endpoint stub',
    };
  }
}
