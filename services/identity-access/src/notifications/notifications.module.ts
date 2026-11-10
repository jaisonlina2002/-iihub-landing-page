import { Global, Module } from '@nestjs/common';

import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';

/**
 * Notifications: who said what about your posts and applications.
 * Global so any feature module can inject NotificationsService without
 * importing this one - the same pattern AuditModule uses. Must still be
 * imported once in AppModule to enter the module graph.
 */
@Global()
@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
