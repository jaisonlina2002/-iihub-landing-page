import { Module } from '@nestjs/common';

import { SessionModule } from '../auth/session/session.module';
import { MailModule } from '../mail/mail.module';
import { RateLimitModule } from '../rate-limit/rate-limit.module';
import { NotificationsController } from './notifications.controller';
import { NotificationCacheService } from './notification-cache.service';
import { NotificationRetentionService } from './notification-retention.service';
import { NotificationCopyService } from './notification-copy.service';
import { NotificationStore } from './notification.store';
import { NotificationsGateway } from './notifications.gateway';
import { NotificationsService } from './notifications.service';

/**
 * SessionModule, not AuthModule: the gateway authenticates a socket with the
 * SessionService, and AuthModule registers the global guards. Importing
 * AuthModule here would make the dependency one-way, so AuthModule could not
 * import this one to write a security alert at sign-in.
 */
@Module({
  imports: [SessionModule, MailModule, RateLimitModule],
  controllers: [NotificationsController],
  providers: [
    NotificationStore,
    NotificationCopyService,
    NotificationCacheService,
    NotificationRetentionService,
    NotificationsGateway,
    NotificationsService,
  ],
  exports: [NotificationsService, NotificationStore],
})
export class NotificationsModule {}
