import { Module } from '@nestjs/common';

import { AuthModule } from '../../identity-service/auth/auth.module';
import { NotificationsModule } from '../../notification-service/notifications/notifications.module';
import { RateLimitModule } from '../../../libs/rate-limit/rate-limit.module';
import { PlatformController } from './platform.controller';
import { PlatformService } from './platform.service';

/**
 * Platform-admin sign-in and organisation review. Prisma and the audit
 * service are global; AuthModule exports the platform token issuer.
 */
@Module({
  imports: [AuthModule, NotificationsModule, RateLimitModule],
  controllers: [PlatformController],
  providers: [PlatformService],
})
export class PlatformModule {}
