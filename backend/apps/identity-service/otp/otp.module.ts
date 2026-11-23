import { Module } from '@nestjs/common';

import { RedisModule } from '../../../libs/cache/redis.module';
import { OTP_PROVIDER } from './otp.constants';
import { OtpService } from './otp.service';
import { CpassOtpProvider } from './providers/cpass.provider';

@Module({
  imports: [RedisModule],
  providers: [
    {
      provide: OTP_PROVIDER,
      useClass: CpassOtpProvider,
    },
    OtpService,
  ],
  exports: [OtpService],
})
export class OtpModule {}
