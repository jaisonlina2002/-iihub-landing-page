import { Module } from '@nestjs/common';

import { ProfileController } from './profile.controller';
import { ProfileService } from './profile.service';
import { ResumeService } from './resume/resume.service';

/**
 * M2-4-05. The session guard is global (AuthModule's APP_GUARD), so the
 * controller needs no extra protection - and PrismaService is global too.
 */
@Module({
  controllers: [ProfileController],
  providers: [ProfileService, ResumeService],
})
export class ProfileModule {}
