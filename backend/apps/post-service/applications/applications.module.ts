import { MediaStoreModule } from '../../media-service/media-store/media-store.module';
import { Module } from '@nestjs/common';

import { NotificationsModule } from '../../notification-service/notifications/notifications.module';
import { ApplicationsController } from './applications.controller';
import { ApplicationsService } from './applications.service';

/**
 * In-app applications between individuals and entity posts. PrismaService is
 * global. NotificationsModule is imported, not relied on as global: it writes
 * the "your application was reviewed" notification through the shared store.
 */
@Module({
  imports: [NotificationsModule, MediaStoreModule],
  controllers: [ApplicationsController],
  providers: [ApplicationsService],
})
export class ApplicationsModule {}
