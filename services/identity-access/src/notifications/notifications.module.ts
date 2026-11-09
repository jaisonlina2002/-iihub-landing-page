import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { MailModule } from '../mail/mail.module';
import { RateLimitModule } from '../rate-limit/rate-limit.module';
import { NotificationsController } from './notifications.controller';
import { NotificationCacheService } from './notification-cache.service';
import { NotificationRetentionService } from './notification-retention.service';
import { NotificationsGateway } from './notifications.gateway';
import { NotificationsService } from './notifications.service';

@Module({
  imports: [AuthModule, MailModule, RateLimitModule],
  controllers: [NotificationsController],
  providers: [
    NotificationCacheService,
    NotificationRetentionService,
    NotificationsGateway,
    NotificationsService,
  ],
  exports: [NotificationsService],
})
export class NotificationsModule {}
