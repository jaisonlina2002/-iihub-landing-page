import { Module } from '@nestjs/common';

import { MailModule } from '../../../libs/mail/mail.module';
import { RateLimitModule } from '../../../libs/rate-limit/rate-limit.module';
import { StorageModule } from '../../../libs/storage/storage.module';
import { NotificationsModule } from '../../notification-service/notifications/notifications.module';
import { RelationshipsModule } from '../../relationship-service/relationships/relationships.module';
import { MessagingContextService } from './messaging-context.service';
import { MessagingWorkerService } from './messaging-worker.service';
import { MessagingController } from './messaging.controller';
import { MessagingService } from './messaging.service';

/**
 * Messaging. NotificationsModule for the socket fan-out (NotificationsGateway)
 * and request notifications; RelationshipsModule to block from a chat;
 * MailModule for the opt-in offline email alerts (through the email outbox).
 * PrismaService and REDIS_CLIENT are global.
 */
@Module({
  imports: [NotificationsModule, RelationshipsModule, RateLimitModule, MailModule, StorageModule],
  controllers: [MessagingController],
  providers: [MessagingService, MessagingContextService, MessagingWorkerService],
  exports: [MessagingService],
})
export class MessagingModule {}
