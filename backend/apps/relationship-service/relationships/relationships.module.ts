import { Module } from '@nestjs/common';

import { NotificationsModule } from '../../notification-service/notifications/notifications.module';
import { RateLimitModule } from '../../../libs/rate-limit/rate-limit.module';
import { OrgFanoutWorkerService } from './org-fanout-worker.service';
import { OrgFollowController } from './org-follow.controller';
import { OrgFollowService } from './org-follow.service';
import { OrgPostFanoutService } from './org-post-fanout.service';
import { RelationshipsController } from './relationships.controller';
import { RelationshipsService } from './relationships.service';

@Module({
  imports: [NotificationsModule, RateLimitModule],
  controllers: [RelationshipsController, OrgFollowController],
  providers: [RelationshipsService, OrgFollowService, OrgPostFanoutService, OrgFanoutWorkerService],
  exports: [RelationshipsService, OrgPostFanoutService],
})
export class RelationshipsModule {}
