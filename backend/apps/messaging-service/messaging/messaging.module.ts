import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import { diskStorage } from 'multer';

import { MailModule } from '../../../libs/mail/mail.module';
import { RateLimitModule } from '../../../libs/rate-limit/rate-limit.module';
import { STORAGE_CONFIG, type StorageConfig } from '../../../libs/storage/storage.config';
import { StorageModule } from '../../../libs/storage/storage.module';
import { NotificationsModule } from '../../notification-service/notifications/notifications.module';
import { RelationshipsModule } from '../../relationship-service/relationships/relationships.module';
import { MESSAGE_ATTACHMENT } from './messaging-attachment-policy';
import { MessagingAttachmentScanService } from './messaging-attachment-scan.service';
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
  imports: [
    NotificationsModule,
    RelationshipsModule,
    RateLimitModule,
    MailModule,
    StorageModule,
    MulterModule.registerAsync({
      imports: [StorageModule],
      inject: [STORAGE_CONFIG],
      useFactory: async ({ incomingDir }: StorageConfig) => {
        await mkdir(incomingDir, { recursive: true });
        return {
          storage: diskStorage({
            destination: incomingDir,
            filename: (_request, _file, done) => done(null, randomUUID()),
          }),
          defParamCharset: 'utf8',
          limits: {
            fileSize: MESSAGE_ATTACHMENT.MAX_BYTES,
            files: 1,
            fields: 0,
            parts: 1,
          },
        };
      },
    }),
  ],
  controllers: [MessagingController],
  providers: [MessagingService, MessagingContextService, MessagingAttachmentScanService, MessagingWorkerService],
  exports: [MessagingService],
})
export class MessagingModule {}
