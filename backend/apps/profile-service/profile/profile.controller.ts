import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { memoryStorage } from 'multer';

import { CurrentSession } from '../../identity-service/auth/session/session.decorators';
import type { SessionPrincipal } from '../../identity-service/auth/session/session.types';
import { ProfilePrivacyDto } from './dto/profile-privacy.dto';
import { ProfileCoverDto } from './dto/profile-cover.dto';
import { ProfileStep1Dto } from './dto/profile-step-1.dto';
import { ProfileStep2Dto } from './dto/profile-step-2.dto';
import { ProfileStep3Dto } from './dto/profile-step-3.dto';
import { UsernameAvailableQueryDto } from './dto/username-available.query.dto';
import { ProfileResumeReviewDto } from './dto/profile-resume-review.dto';
import { ProfileService } from './profile.service';
import { ResumeService } from './resume/resume.service';
import { RESUME_UPLOAD, type UploadedResume } from './resume/resume-text';

/**
 * M2-4-05: one endpoint per profile-setup step, all behind the global
 * SessionGuard (no @Public anywhere). Every handler acts on the session's
 * own user only - there is no id in the path to tamper with.
 */
@Controller('api/profile')
export class ProfileController {
  constructor(
    private readonly profileService: ProfileService,
    private readonly resumeService: ResumeService,
  ) {}

  /** The saved state of all three steps, for reloading the screens. */
  @Get('setup')
  setup(@CurrentSession() session: SessionPrincipal) {
    return this.profileService.getSetup(session.userId);
  }

  /** Another person's cover, for signed-in readers, only when their profile is public; anything else answers null - never the row. */
  @Get('users/:userId/cover')
  publicCover(@Param('userId', ParseUUIDPipe) userId: string) {
    return this.profileService.publicCoverOf(userId);
  }

  /** The picture across the top of the person's profile card. */
  @Put('cover')
  @HttpCode(HttpStatus.OK)
  saveCover(@CurrentSession() session: SessionPrincipal, @Body() dto: ProfileCoverDto) {
    return this.profileService.saveCover(session.userId, dto.cover);
  }

  @Put('setup/step-1')
  @HttpCode(HttpStatus.OK)
  saveStep1(
    @CurrentSession() session: SessionPrincipal,
    @Body() dto: ProfileStep1Dto,
  ) {
    return this.profileService.saveStep1(session.userId, dto);
  }

  @Put('setup/step-2')
  @HttpCode(HttpStatus.OK)
  saveStep2(
    @CurrentSession() session: SessionPrincipal,
    @Body() dto: ProfileStep2Dto,
  ) {
    return this.profileService.saveStep2(session.userId, dto);
  }

  @Put('setup/step-3')
  @HttpCode(HttpStatus.OK)
  saveStep3(
    @CurrentSession() session: SessionPrincipal,
    @Body() dto: ProfileStep3Dto,
  ) {
    return this.profileService.saveStep3(session.userId, dto);
  }

  /**
   * Reads a resume (PDF or .docx, up to 5 MB), keeps it for its owner
   * (replacing any earlier one) and saves what it contains to the person's
   * own profile (ProfileService.applyResume). Returns the parsed fields, the
   * saved profile and counts of what changed.
   */
  @Post('resume')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor(RESUME_UPLOAD.FIELD, {
      storage: memoryStorage(),
      limits: { fileSize: RESUME_UPLOAD.MAX_BYTES, files: 1 },
    }),
  )
  async uploadResume(
    @CurrentSession() session: SessionPrincipal,
    @UploadedFile() file: UploadedResume | undefined,
  ) {
    const { fields, file: info, previous, importMeta } = await this.resumeService.save(session.userId, file);
    // The profile is updated in the same request; a failure here is an error
    // response, so the page never reports success for an unsaved profile.
    // The stored file stays, and uploading again is safe (the sync is idempotent).
    const { profile, applied } = await this.profileService.applyResume(session.userId, fields, previous, importMeta);
    return { ...fields, file: info, profile, applied };
  }

  /** Details of the stored resume, or `{ file: null }`. */
  @Get('resume')
  async resumeInfo(@CurrentSession() session: SessionPrincipal) {
    return { file: await this.resumeService.info(session.userId) };
  }

  /** Hidden legacy and older-resume values, for the signed-in owner only. */
  @Get('resume/review')
  resumeReview(@CurrentSession() session: SessionPrincipal) {
    return this.profileService.getResumeReview(session.userId);
  }

  /** Keeps or discards selected review items. */
  @Post('resume/review')
  @HttpCode(HttpStatus.OK)
  applyResumeReview(
    @CurrentSession() session: SessionPrincipal,
    @Body() dto: ProfileResumeReviewDto,
  ) {
    return this.profileService.applyResumeReview(session.userId, dto);
  }

  /** The stored resume file, as a download. */
  @Get('resume/file')
  async downloadResume(
    @CurrentSession() session: SessionPrincipal,
    @Res() response: Response,
  ) {
    const resume = await this.resumeService.download(session.userId);
    response
      .set({
        'Content-Type': resume.contentType,
        'Content-Length': String(resume.sizeBytes),
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(resume.fileName)}`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
      })
      .end(Buffer.from(resume.content));
  }

  @Delete('resume')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteResume(@CurrentSession() session: SessionPrincipal) {
    await this.resumeService.remove(session.userId);
  }

  /** Who can see the profile and whether contact details are hidden. Set on the account page. */
  @Get('privacy')
  privacy(@CurrentSession() session: SessionPrincipal) {
    return this.profileService.getPrivacy(session.userId);
  }

  @Put('privacy')
  @HttpCode(HttpStatus.OK)
  savePrivacy(
    @CurrentSession() session: SessionPrincipal,
    @Body() dto: ProfilePrivacyDto,
  ) {
    return this.profileService.savePrivacy(session.userId, dto);
  }

  /** The live Available / Taken check on the step-1 username field. */
  @Get('username-available')
  usernameAvailable(
    @CurrentSession() session: SessionPrincipal,
    @Query() query: UsernameAvailableQueryDto,
  ) {
    return this.profileService.checkUsernameAvailable(
      session.userId,
      query.username,
    );
  }
}
