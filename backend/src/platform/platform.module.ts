import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { RateLimitModule } from '../rate-limit/rate-limit.module';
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
