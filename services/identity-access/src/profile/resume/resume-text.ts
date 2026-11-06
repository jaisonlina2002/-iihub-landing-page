import { BadRequestException } from '@nestjs/common';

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
  NO_TEXT:
    'We could not read any text in that file. If it is a scanned image, upload a text-based PDF or a .docx instead.',
  UNREADABLE:
    'We could not open that file. Try saving it again and re-uploading.',
  MISSING: 'Choose a resume file to upload.',
} as const;

export type ResumeKind = 'pdf' | 'docx' | 'txt';

/** The content type each kind is stored and served with. */
export const RESUME_CONTENT_TYPES: Record<ResumeKind, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: 'text/plain; charset=utf-8',
};

/** Decides what a file really is from its first bytes, not its name or type. */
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

/** The plain text of a PDF, .docx or .txt resume. Throws a 400 with a clear message. */
export async function extractResumeText(
  file: UploadedResume | undefined,
): Promise<string> {
  if (!file) throw new BadRequestException(RESUME_MESSAGES.MISSING);
  if (file.size === 0 || file.buffer.length === 0) {
    throw new BadRequestException(RESUME_MESSAGES.EMPTY);
  }

  const kind = detectKind(file);
  if (!kind) throw new BadRequestException(RESUME_MESSAGES.UNSUPPORTED);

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
  return text;
}
