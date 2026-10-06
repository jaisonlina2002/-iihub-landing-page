import { Module } from '@nestjs/common';

import { RateLimitModule } from '../rate-limit/rate-limit.module';

import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

@Module({
  imports: [RateLimitModule],
  controllers: [AuthController],
  providers: [AuthService],
})
export class AuthModule {}