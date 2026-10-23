import { Module } from '@nestjs/common';

import { OrganisationProfileController } from './organisation-profile.controller';
import { OrganisationProfileService } from './organisation-profile.service';

/** Organisation / institution profile setup. PrismaService is global. */
@Module({
  controllers: [OrganisationProfileController],
  providers: [OrganisationProfileService],
})
export class OrganisationModule {}
