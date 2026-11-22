import { Module } from '@nestjs/common';

import { AffiliationsModule } from '../../organization-service/affiliations/affiliations.module';
import { MediaStoreModule } from '../../media-service/media-store/media-store.module';
import { StorageModule } from '../../../libs/storage/storage.module';
import { ProfileController } from './profile.controller';
import { ProfileService } from './profile.service';
import { ResumeFileBackfillService } from './resume/resume-file-backfill.service';
import { ResumeService } from './resume/resume.service';
import { RESUME_TEXT_EXTRACTOR, resumeTextExtractorFor } from './resume/resume-text-extractor';
import { ResumeScanService, ResumeScanWorker } from './resume/resume-scan.service';

/**
 * M2-4-05. The session guard is global (AuthModule's APP_GUARD), so the
 * controller needs no extra protection - and PrismaService is global too.
 *
 * StorageModule is imported for the malware scanner: a resume is a file the
 * person can download again, so it is only served once a scanner has cleared
 * it.
 */
@Module({
  imports: [AffiliationsModule, StorageModule, MediaStoreModule],
  controllers: [ProfileController],
  providers: [
    ProfileService,
    ResumeService,
    ResumeFileBackfillService,
    ResumeScanService,
    ResumeScanWorker,
    // Resumes are opened in the media processor sandbox when MEDIA_PROCESSOR_URL is set.
    { provide: RESUME_TEXT_EXTRACTOR, useFactory: () => resumeTextExtractorFor() },
  ],
})
export class ProfileModule {}
