import { Module } from '@nestjs/common';

import { StorageModule } from '../../../libs/storage/storage.module';
import { OrgLogoController } from './org-logo.controller';
import { OrgLogoService } from './org-logo.service';

/** Organisation and institution logos. PrismaService is global. */
@Module({
  imports: [StorageModule],
  controllers: [OrgLogoController],
  providers: [OrgLogoService],
  exports: [OrgLogoService],
})
export class LogoModule {}
