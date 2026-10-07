import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { RedisModule } from '../redis/redis.module';
import { OTP_PROVIDER } from './otp.constants';
import { OtpService } from './otp.service';
import { CpassOtpProvider } from './providers/cpass.provider';
import { LocalOtpProvider } from './providers/local.provider';

@Module({
  imports: [RedisModule],
  providers: [
    {
      provide: OTP_PROVIDER,
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const provider = configService.get<string>('OTP_PROVIDER', 'local');
        return provider === 'cpass'
          ? new CpassOtpProvider(configService)
          : new LocalOtpProvider(configService);
      },
    },
    OtpService,
  ],
  exports: [OtpService],
})
export class OtpModule {}
