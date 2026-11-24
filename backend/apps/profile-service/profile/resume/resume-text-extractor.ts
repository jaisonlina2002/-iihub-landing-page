import {
  BadRequestException,
  Logger,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';

import { normaliseResumeLinks } from './resume-parser';
import {
  extractResumeText,
  RESUME_MESSAGES,
  RESUME_UPLOAD,
  ResumeGuardError,
  type ExtractedResumeText,
  type ResumeKind,
  type UploadedResume,
} from './resume-text';

/**
 * Reading a resume means opening an untrusted PDF or Word file (pdf-parse,
 * mammoth), the same kind of risk as decoding an uploaded image. So on staging
 * and production it runs in the media processor container (no database
 * password, no keys, no media disk, no internet), like image decoding:
 * the API sends the bytes, the processor answers with the text.
 *
 * In development and tests (MEDIA_PROCESSOR_URL unset) the same code runs
 * in-process (LocalResumeTextExtractor).
 */
export interface ResumeTextExtractor {
  extract(file: UploadedResume | undefined): Promise<ExtractedResumeText>;
}

export const RESUME_TEXT_EXTRACTOR = 'RESUME_TEXT_EXTRACTOR';
export const RESUME_READ_UNAVAILABLE = 'Reading resumes is unavailable right now. Try again in a minute.';

export class LocalResumeTextExtractor implements ResumeTextExtractor {
  async extract(file: UploadedResume | undefined): Promise<ExtractedResumeText> {
    try {
      return await extractResumeText(file);
    } catch (error) {
      if (error instanceof ResumeGuardError) {
        new Logger('LocalResumeTextExtractor').warn(`resume.guard.reject marker=${error.pdfMarker}`);
      }
      throw error;
    }
  }
}

class UnavailableResumeTextExtractor implements ResumeTextExtractor {
  async extract(): Promise<never> {
    throw new ServiceUnavailableException(RESUME_READ_UNAVAILABLE);
  }
}

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;
const KNOWN_MESSAGES = new Set<string>(Object.values(RESUME_MESSAGES));
const KINDS: readonly ResumeKind[] = ['pdf', 'docx'];

/** The API's side: the cheap checks here, the file itself opened in the processor. */
export class RemoteResumeTextExtractor implements ResumeTextExtractor {
  private readonly logger = new Logger(RemoteResumeTextExtractor.name);

  constructor(
    private readonly baseUrl: string,
    private readonly token: string,
    private readonly fetchImpl: FetchLike = fetch,
    private readonly timeoutMs = 30_000,
  ) {}

  async extract(file: UploadedResume | undefined): Promise<ExtractedResumeText> {
    if (!file) throw new BadRequestException(RESUME_MESSAGES.MISSING);
    if (file.size === 0 || file.buffer.length === 0) throw new BadRequestException(RESUME_MESSAGES.EMPTY);
    if (file.size > RESUME_UPLOAD.MAX_BYTES || file.buffer.length > RESUME_UPLOAD.MAX_BYTES) throw new PayloadTooLargeException(RESUME_MESSAGES.TOO_LARGE);

    let response: Response;
    try {
      response = await this.fetchImpl(`${this.baseUrl.replace(/\/+$/, '')}/resume-text`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.token}`,
          'Content-Type': 'application/octet-stream',
          'X-File-Name': encodeURIComponent(file.originalname ?? ''),
          'X-File-Type': encodeURIComponent(file.mimetype ?? ''),
        },
        body: new Uint8Array(file.buffer),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      this.logger.warn(`resume.read.unavailable ${(error as Error).message.slice(0, 80)}`);
      throw new ServiceUnavailableException(RESUME_READ_UNAVAILABLE);
    }
    const body = (await response.json().catch(() => ({}))) as { text?: unknown; kind?: unknown; links?: unknown; message?: unknown };
    if (response.ok && typeof body.text === 'string' && KINDS.includes(body.kind as ResumeKind)) {
      const links = normaliseResumeLinks(body.links);
      return { text: body.text, kind: body.kind as ResumeKind, ...(Object.keys(links).length ? { links } : {}) };
    }
    // The processor's own refusal (unsupported, unreadable, no text...): pass on
    // only the messages this service itself would say.
    const message = typeof body.message === 'string' && KNOWN_MESSAGES.has(body.message) ? body.message : null;
    if (message && response.status === 413) throw new PayloadTooLargeException(message);
    if (message && response.status === 400) throw new BadRequestException(message);
    this.logger.warn(`resume.read.unavailable status=${response.status}`);
    throw new ServiceUnavailableException(RESUME_READ_UNAVAILABLE);
  }
}

/** MEDIA_PROCESSOR_URL and _TOKEN set (staging, production): the processor reads resumes. */
export function resumeTextExtractorFor(env: NodeJS.ProcessEnv = process.env): ResumeTextExtractor {
  const url = (env.MEDIA_PROCESSOR_URL ?? '').trim();
  const token = (env.MEDIA_PROCESSOR_TOKEN ?? '').trim();
  const appEnv = (env.APP_ENV ?? '').trim().toLowerCase();
  const nodeEnv = (env.NODE_ENV ?? '').trim().toLowerCase();
  if (!url && !token && !['production', 'staging'].includes(appEnv) && nodeEnv !== 'production') {
    return new LocalResumeTextExtractor();
  }
  try {
    const parsed = new URL(url);
    if (
      ['http:', 'https:'].includes(parsed.protocol) &&
      !parsed.username && !parsed.password && !parsed.search && !parsed.hash &&
      token.length >= 32
    ) {
      return new RemoteResumeTextExtractor(url, token);
    }
  } catch {
    // Missing or malformed configuration must not fall back to local parsing.
  }
  new Logger('ResumeTextExtractor').error('Resume processing unavailable: invalid media processor configuration.');
  return new UnavailableResumeTextExtractor();
}
