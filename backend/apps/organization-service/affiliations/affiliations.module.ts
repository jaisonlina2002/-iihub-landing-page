import { Module } from '@nestjs/common';

import { RateLimitModule } from '../../../libs/rate-limit/rate-limit.module';
import { AffiliationsController } from './affiliations.controller';
import { OrgPeopleController } from './org-people.controller';
import { AffiliationsService } from './affiliations.service';

/**
 * LinkedIn-style links between people and organisation / institution pages.
 * Exported so the profile save can check and rebuild a person's links in its
 * own transaction. PrismaService and AuditService are global.
 */
@Module({
  imports: [RateLimitModule],
  controllers: [AffiliationsController, OrgPeopleController],
  providers: [AffiliationsService],
  exports: [AffiliationsService],
})
export class AffiliationsModule {}
