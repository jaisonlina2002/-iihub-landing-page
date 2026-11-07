import { Module } from '@nestjs/common';

import { NotificationsModule } from '../notifications/notifications.module';
import { AlertMatcherService } from './alert-matcher.service';
import { AlertsController } from './alerts.controller';
import { AlertsService } from './alerts.service';

@Module({
  imports: [NotificationsModule],
  controllers: [AlertsController],
  providers: [AlertsService, AlertMatcherService],
  exports: [AlertMatcherService],
})
export class AlertsModule {}
