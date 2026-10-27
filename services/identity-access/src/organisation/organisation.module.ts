import { Module } from '@nestjs/common';

import { PagesController } from './pages.controller';
import { PagesService } from './pages.service';
import { OrganisationProfileController } from './organisation-profile.controller';
import { OrganisationProfileService } from './organisation-profile.service';

/** Organisation / institution profile setup. PrismaService is global. */
@Module({
  controllers: [OrganisationProfileController, PagesController],
  providers: [OrganisationProfileService, PagesService],
})
export class OrganisationModule {}
