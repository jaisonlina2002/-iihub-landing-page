import { Module } from '@nestjs/common';

import { NotificationsModule } from '../../notification-service/notifications/notifications.module';
import { AssociationRetentionService } from './association-retention.service';
import { AssociationsController } from './associations.controller';
import { AssociationsService } from './associations.service';
import { InstitutionAssociationsController } from './institution-associations.controller';
import { InstitutionFanoutWorkerService } from './institution-fanout-worker.service';
import { InstitutionPostFanoutService } from './institution-post-fanout.service';

/**
 * Consented person <-> institution associations (Institution Workspace step 3).
 * PrismaService and AuditService are global; NotificationsModule is imported
 * for the request / decision notifications.
 */
@Module({
  imports: [NotificationsModule],
  controllers: [AssociationsController, InstitutionAssociationsController],
  providers: [
    AssociationsService,
    AssociationRetentionService,
    InstitutionPostFanoutService,
    InstitutionFanoutWorkerService,
  ],
  exports: [AssociationsService, InstitutionPostFanoutService],
})
export class AssociationsModule {}
