import { Module } from '@nestjs/common';

import { NotificationsModule } from '../notifications/notifications.module';
import { AlertWorkerService } from './alert-worker.service';
import { AlertMatcherService } from './alert-matcher.service';
import { AlertsController } from './alerts.controller';
import { AlertsService } from './alerts.service';

@Module({
  imports: [NotificationsModule],
  controllers: [AlertsController],
  providers: [AlertsService, AlertMatcherService, AlertWorkerService],
  exports: [AlertMatcherService],
})
export class AlertsModule {}
