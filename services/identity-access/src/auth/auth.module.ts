import { Module } from '@nestjs/common';

import { OtpModule } from '../otp/otp.module';
import { RateLimitModule } from '../rate-limit/rate-limit.module';

import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

@Module({
  imports: [RateLimitModule, OtpModule],
  controllers: [AuthController],
  providers: [AuthService],
})
export class AuthModule {}