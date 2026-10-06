import {
  Body,
  Controller,
  Get,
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
import { LogoutDto } from './dto/logout.dto';
import { MeDto } from './dto/me.dto';
import { RegisterDto } from './dto/register.dto';
import { ResendOtpDto } from './dto/resend-otp.dto';
import { VerifyOtpDto } from './dto/verify-otp.dto';

@Controller('api/auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @UseGuards(RateLimitGuard)
  @Post('register')
  register(@Body() _registerDto: RegisterDto) {
    return {
      message: 'Register endpoint stub',
    };
  }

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

  @Post('logout')
  logout(@Body() _logoutDto: LogoutDto) {
    return {
      message: 'Logout endpoint stub',
    };
  }

  @UseGuards(RateLimitGuard)
  @Post('otp/verify')
  verifyOtp(@Body() _verifyOtpDto: VerifyOtpDto) {
    return {
      message: 'OTP verification endpoint stub',
    };
  }

  @UseGuards(RateLimitGuard)
  @Post('otp/resend')
  resendOtp(@Body() _resendOtpDto: ResendOtpDto) {
    return {
      message: 'OTP resend endpoint stub',
    };
  }

  @Get('me')
  me(@Query() _meDto: MeDto) {
    return {
      message: 'Current user endpoint stub',
    };
  }

  @Get('callback')
  callback(@Query() _callbackDto: CallbackDto) {
    return {
      message: 'OAuth callback endpoint stub',
    };
  }
}