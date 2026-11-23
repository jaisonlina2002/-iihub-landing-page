import { Module } from '@nestjs/common';

import { LogoModule } from '../logo/logo.module';
import { MediaStoreModule } from '../../media-service/media-store/media-store.module';
import { PagesController } from './pages.controller';
import { PagesService } from './pages.service';
import { OrgDashboardController } from './org-dashboard.controller';
import { OrgPostInsightsController } from './org-post-insights.controller';
import { OrgDashboardService } from './org-dashboard.service';
import { OrgVerificationController } from './org-verification.controller';
import { OrganisationProfileController } from './organisation-profile.controller';
import { OrganisationProfileService } from './organisation-profile.service';

/** Organisation / institution profile setup. PrismaService is global. */
@Module({
  controllers: [
    OrganisationProfileController,
    OrgDashboardController,
    OrgPostInsightsController,
    OrgVerificationController,
    PagesController,
  ],
  providers: [OrganisationProfileService, OrgDashboardService, PagesService],
  imports: [LogoModule, MediaStoreModule],
})
export class OrganisationModule {}
