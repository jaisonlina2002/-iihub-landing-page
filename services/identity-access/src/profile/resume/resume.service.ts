import { Injectable } from '@nestjs/common';

import { parseResumeText, type ParsedResume } from './resume-parser';
import { extractResumeText, type UploadedResume } from './resume-text';

/**
 * Reads an uploaded resume and returns the profile fields it contains.
 *
 * Nothing is stored: the file lives in memory for the length of the request,
 * and the result is only SUGGESTIONS for the person to review. They are saved
 * by the normal profile-setup steps, never by this call.
 */
@Injectable()
export class ResumeService {
  async parse(file: UploadedResume | undefined): Promise<ParsedResume> {
    return parseResumeText(await extractResumeText(file));
  }
}
