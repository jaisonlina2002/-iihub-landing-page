import { Module } from '@nestjs/common';

import { AuthModule } from '../../identity-service/auth/auth.module';
import { NotificationsModule } from '../../notification-service/notifications/notifications.module';
import { RateLimitModule } from '../../../libs/rate-limit/rate-limit.module';
import { PlatformController } from './platform.controller';
import { PlatformService } from './platform.service';

/**
 * The platform super admin's own module: sign-in, organisation/institution
 * review and the audit trail. Distinct from organisation membership admins,
 * with its own audience and cookie (i2hub_pa).
 */
@Module({
  imports: [AuthModule, NotificationsModule, RateLimitModule],
  controllers: [PlatformController],
  providers: [PlatformService],
})
export class PlatformAdminModule {}
