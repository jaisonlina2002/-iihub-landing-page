import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';

import { RESUME_GUARD_RULES, UploadGuard, safeUploadName } from '../../../media-service/media/upload-guard';

/** A file as multer hands it over (kept in memory, never written to disk). */
export interface UploadedResume {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
  size: number;
}

export const RESUME_UPLOAD = {
  /** Larger files are refused by the upload layer (HTTP 413). */
  MAX_BYTES: 5 * 1024 * 1024,
  /** The form field the file arrives in. */
  FIELD: 'resume',
} as const;

export const RESUME_MESSAGES = {
  UNSUPPORTED:
    'Upload a PDF, Word (.docx) or text file. If your resume is an older .doc, save it as PDF or .docx first.',
  EMPTY: 'That file is empty.',
  TOO_LARGE: 'That file is larger than 5 MB.',
  NO_TEXT:
    'We could not read any text in that file. If it is a scanned image, upload a text-based PDF or a .docx instead.',
  UNREADABLE:
    'We could not open that file. Try saving it again and re-uploading.',
  MISSING: 'Choose a resume file to upload.',
  UNSAFE_CONTENT: 'That file contains content this service will not accept.',
  UNSAFE_ARCHIVE: 'That archive contains files this service will not accept.',
  INFECTED: 'That file failed the security scan and was not saved.',
  SCAN_FAILED: 'That file could not be checked. Upload it again.',
  PENDING_SCAN: 'This file is waiting for a security scan and cannot be opened yet.',
} as const;

export type ResumeKind = 'pdf' | 'docx' | 'txt';

/** The content type each kind is stored and served with. */
export const RESUME_CONTENT_TYPES: Record<ResumeKind, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: 'text/plain; charset=utf-8',
};

/**
 * Decides what a file really is from its first bytes, not its name or type.
 *
 * ADVISORY ONLY: the upload guard decides what is ACCEPTED, and it is stricter
 * than this (it checks the bytes of an Office file, refuses hostile payloads
 * and judges what an archive carries). This is kept for the log line that
 * says which kind a failed upload claimed to be.
 */
export function detectKind(file: UploadedResume): ResumeKind | null {
  // No file (or a bodyless upload): nothing to sniff, the caller's own
  // missing-file guard answers 400.
  if (!file?.buffer) return null;
  const { buffer } = file;
  const name = file.originalname.toLowerCase();

  if (buffer.subarray(0, 5).toString('latin1') === '%PDF-') return 'pdf';

  // A .docx is a zip archive; the ".doc" format is not, and is not supported.
  if (
    buffer.length > 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04
  ) {
    return name.endsWith('.docx') ? 'docx' : null;
  }

  // Plain text: a .txt name, and no NUL bytes in the first chunk.
  if (name.endsWith('.txt') && !buffer.subarray(0, 4096).includes(0))
    return 'txt';

  return null;
}

/**
 * Decides what a resume really is, and refuses one that carries anything it
 * should not.
 *
 * The upload guard is the authority: it matches the magic bytes against the
 * allow-list, so a renamed file cannot slip through, it refuses the payloads
 * that carry attack surface (script code, a PE executable, a PDF with
 * JavaScript or an OpenAction), and it opens a .docx - which is a ZIP - to
 * judge what the archive carries.
 *
 * Returns the kind, or throws a 400 with a message the person can act on.
 */
export async function inspectResume(file: UploadedResume): Promise<ResumeKind> {
  const declared = file.mimetype.split(';')[0].trim().toLowerCase();
  const display = safeUploadName(file.originalname);
  const result = await new UploadGuard(RESUME_GUARD_RULES).guard({
    filename: display ?? 'resume',
    declaredMime: declared,
    buffer: file.buffer,
  });

  if (!result.ok) {
    if (result.code === 'hostile-payload') {
      throw new BadRequestException(RESUME_MESSAGES.UNSAFE_CONTENT);
    }
    if (result.code === 'unsafe-archive') {
      throw new BadRequestException(RESUME_MESSAGES.UNSAFE_ARCHIVE);
    }
    if (result.code === 'too-large') {
      throw new PayloadTooLargeException(RESUME_MESSAGES.TOO_LARGE);
    }
    if (result.code === 'empty') {
      throw new BadRequestException(RESUME_MESSAGES.EMPTY);
    }
    throw new BadRequestException(RESUME_MESSAGES.UNSUPPORTED);
  }
  return result.kind as ResumeKind;
}

/** `import()` gives the module's `default` under ESM and the module itself under CommonJS. */
const unwrap = <T>(loaded: unknown): T =>
  ((loaded as { default?: unknown }).default ?? loaded) as T;

async function readPdf(buffer: Buffer): Promise<string> {
  // The inner file avoids the package index, which tries to open a sample
  // PDF from disk when it is loaded.
  const loaded = await import('pdf-parse/lib/pdf-parse.js');
  const pdfParse =
    unwrap<(data: Uint8Array) => Promise<{ text: string }>>(loaded);
  // A plain Uint8Array, not the Buffer subclass: the PDF engine type-checks
  // its input and rejects a Buffer created in another JavaScript realm.
  return (await pdfParse(new Uint8Array(buffer))).text;
}

async function readDocx(buffer: Buffer): Promise<string> {
  const loaded = await import('mammoth');
  const mammoth = unwrap<{
    extractRawText: (input: { buffer: Buffer }) => Promise<{ value: string }>;
  }>(loaded);
  return (await mammoth.extractRawText({ buffer })).value;
}

/**
 * The plain text of a PDF, .docx or .txt resume, and the kind it really is.
 *
 * The upload guard decides the kind in the same pass that decides whether the
 * file is acceptable, so a caller never has to classify the file twice or
 * guess. Throws a 400 with a clear message.
 */
export async function extractResumeText(
  file: UploadedResume | undefined,
): Promise<{ text: string; kind: ResumeKind }> {
  if (!file) throw new BadRequestException(RESUME_MESSAGES.MISSING);
  if (file.size === 0 || file.buffer.length === 0) {
    throw new BadRequestException(RESUME_MESSAGES.EMPTY);
  }
  if (file.size > RESUME_UPLOAD.MAX_BYTES) {
    throw new PayloadTooLargeException(RESUME_MESSAGES.TOO_LARGE);
  }

  // The guard decides what the file is; only a file it accepted is read.
  const kind = await inspectResume(file);

  let text: string;
  try {
    text =
      kind === 'pdf'
        ? await readPdf(file.buffer)
        : kind === 'docx'
          ? await readDocx(file.buffer)
          : file.buffer.toString('utf8');
  } catch {
    throw new BadRequestException(RESUME_MESSAGES.UNREADABLE);
  }

  if (!text.trim()) throw new BadRequestException(RESUME_MESSAGES.NO_TEXT);
  return { text, kind };
}
