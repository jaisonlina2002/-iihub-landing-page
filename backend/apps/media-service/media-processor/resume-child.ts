import { HttpException } from '@nestjs/common';

import {
  extractResumeText,
  RESUME_MESSAGES,
  ResumeGuardError,
  type UploadedResume,
} from '../../profile-service/profile/resume/resume-text';
import { normaliseResumeLinks } from '../../profile-service/profile/resume/resume-parser';
import { RESUME_TEXT_MAX_BYTES } from './resume-process';

const knownMessages = new Set<string>(Object.values(RESUME_MESSAGES));

process.once('message', (message: UploadedResume) => {
  void (async () => {
    try {
      const result = await extractResumeText(message);
      if (Buffer.byteLength(result.text, 'utf8') > RESUME_TEXT_MAX_BYTES) {
        throw new HttpException(RESUME_MESSAGES.UNREADABLE, 400);
      }
      const links = normaliseResumeLinks(result.links);
      return { status: 200, text: result.text, kind: result.kind, ...(Object.keys(links).length ? { links } : {}) };
    } catch (error) {
      if (error instanceof HttpException && knownMessages.has(error.message)) {
        return {
          status: error.getStatus(),
          message: error.message,
          ...(error instanceof ResumeGuardError ? { pdfMarker: error.pdfMarker } : {}),
        };
      }
      return { status: 500 };
    }
  })().then((result) => {
    process.stdout.write(JSON.stringify(result), () => process.exit(0));
  });
});
