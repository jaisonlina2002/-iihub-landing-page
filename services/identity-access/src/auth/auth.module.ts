import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';

import { OtpModule } from '../otp/otp.module';
import { RateLimitModule } from '../rate-limit/rate-limit.module';

import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { RegistrationService } from './registration/registration.service';
import { jwtOptionsFromConfig } from './session/jwt.config';
import { SessionGuard } from './session/session.guard';
import { SessionService } from './session/session.service';

@Module({
  imports: [
    RateLimitModule,
    OtpModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: jwtOptionsFromConfig,
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    RegistrationService,
    SessionService,
    // Global: every route in the app needs a live session unless @Public().
    { provide: APP_GUARD, useClass: SessionGuard },
  ],
  exports: [SessionService],
})
export class AuthModule {}
