import { MediaStoreModule } from '../../media-service/media-store/media-store.module';
import { Module } from '@nestjs/common';

import { SessionModule } from '../../identity-service/auth/session/session.module';
import { MailModule } from '../../../libs/mail/mail.module';
import { RateLimitModule } from '../../../libs/rate-limit/rate-limit.module';
import { NotificationsController } from './notifications.controller';
import { NotificationCacheService } from './notification-cache.service';
import { NotificationRetentionService } from './notification-retention.service';
import { DashboardLiveService } from './dashboard-live.service';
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
  imports: [SessionModule, MailModule, RateLimitModule, MediaStoreModule],
  controllers: [NotificationsController],
  providers: [
    NotificationStore,
    NotificationCacheService,
    NotificationRetentionService,
    NotificationsGateway,
    DashboardLiveService,
    NotificationsService,
  ],
  // The gateway is exported for messaging's live events (emitEvent).
  exports: [NotificationsService, NotificationStore, NotificationsGateway],
})
export class NotificationsModule {}
