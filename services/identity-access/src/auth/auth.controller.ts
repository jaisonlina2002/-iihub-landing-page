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
    private readonly sessionService: SessionService,
  ) {}

  @Public()
  @UseGuards(RateLimitGuard)
  @Post('register')
  register(@Body() _registerDto: RegisterDto) {
    return {
      message: 'Register endpoint stub',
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
  verifyOtp(@Body() _verifyOtpDto: VerifyOtpDto) {
    return {
      message: 'OTP verification endpoint stub',
    };
  }

  @Public()
  @UseGuards(RateLimitGuard)
  @Post('otp/resend')
  resendOtp(@Body() _resendOtpDto: ResendOtpDto) {
    return {
      message: 'OTP resend endpoint stub',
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
