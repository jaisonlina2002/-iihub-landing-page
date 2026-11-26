import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';

import { RESUME_GUARD_RULES, UploadGuard, type PdfGuardMarker } from '../../../media-service/media/upload-guard';
import { inspectPdfSyntax, PdfSyntaxError } from '../../../media-service/media/pdf-syntax';
import { inspectPdfStructure, PdfInspectionError } from './pdf-inspection';
import { normaliseAnnotationLink, type ResumeLinks } from './resume-parser';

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
    'Upload a PDF, Word (.docx) resume. An older .doc file must be saved as PDF or .docx first.',
  EMPTY: 'That file is empty.',
  TOO_LARGE: 'That file is larger than 5 MB.',
  NO_TEXT:
    'We could not read any text in that file. If it is a scanned image, upload a text-based PDF or a .docx instead.',
  UNREADABLE:
    'We could not open that file. Try saving it again and re-uploading.',
  MISSING: 'Choose a resume file to upload.',
  UNSAFE_CONTENT: 'That file contains content this service will not accept.',
  PDF_UNVERIFIABLE: 'We could not safely check that PDF. Try saving it again or upload a DOCX file.',
  PDF_UNAVAILABLE: 'PDF resume uploads are temporarily unavailable. Upload a DOCX file instead.',
  PDF_ENCRYPTED: 'That PDF is password-protected. Save a copy without a password and upload it again.',
  PDF_TOO_MANY_PAGES: 'That PDF has more than 20 pages. Upload a shorter resume.',
  UNSAFE_ARCHIVE: 'That archive contains files this service will not accept.',
  INFECTED: 'That file failed the security scan and was not saved.',
  SCAN_FAILED: 'That file could not be checked. Upload it again.',
  PENDING_SCAN: 'This file is waiting for a security scan and cannot be opened yet.',
} as const;

export type ResumeKind = 'pdf' | 'docx';

export interface ExtractedResumeText {
  text: string;
  kind: ResumeKind;
  links?: ResumeLinks;
}

export class ResumeGuardError extends BadRequestException {
  constructor(readonly pdfMarker: PdfGuardMarker) {
    super(RESUME_MESSAGES.UNSAFE_CONTENT);
  }
}

/** The content type each kind is stored and served with. */
export const RESUME_CONTENT_TYPES: Record<ResumeKind, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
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
  const result = await new UploadGuard(RESUME_GUARD_RULES).guard({
    filename: file.originalname,
    declaredMime: declared,
    buffer: file.buffer,
  });

  if (!result.ok) {
    if (result.code === 'hostile-payload') {
      if (result.pdfMarker) throw new ResumeGuardError(result.pdfMarker);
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

async function readDocx(buffer: Buffer): Promise<string> {
  const loaded = await import('mammoth');
  const mammoth = unwrap<{
    extractRawText: (input: { buffer: Buffer }) => Promise<{ value: string }>;
  }>(loaded);
  return (await mammoth.extractRawText({ buffer })).value;
}

/**
 * The two structural checks a PDF passes before any parser reads its text:
 *
 *  1. inspectPdfSyntax - our own strict byte-level reading of every object in
 *     every revision and object stream: duplicate keys, hidden objects,
 *     encryption, refused actions and keys, unsafe URIs and non-local
 *     OpenActions are refused. This covers what forgiving parsers hide.
 *  2. inspectPdfStructure - pdf-lib's view of the document as a reader sees it
 *     (page tree, link annotations, mailto rules).
 *
 * The raw-byte guard (inspectResume) has already run. Every layer fails closed
 * on what threatens the server: an encrypted, malformed, ambiguous or
 * over-limit PDF is refused. A PDF that merely carries actions, forms or
 * links ('unsafe') is NOT refused since 26 Nov 2026: honest resumes carry
 * them, and ClamAV scans every resume before anyone else can open it.
 */
export async function inspectResumePdf(buffer: Buffer): Promise<void> {
  try {
    inspectPdfSyntax(buffer);
  } catch (error) {
    if (!(error instanceof PdfSyntaxError)) throw error;
    if (error.reason === 'encrypted') throw new BadRequestException(RESUME_MESSAGES.PDF_ENCRYPTED);
    if (error.reason !== 'unsafe') throw new BadRequestException(RESUME_MESSAGES.PDF_UNVERIFIABLE);
  }
  try {
    await inspectPdfStructure(buffer);
  } catch (error) {
    if (!(error instanceof PdfInspectionError)) throw error;
    if (error.reason !== 'unsafe') throw new BadRequestException(RESUME_MESSAGES.PDF_UNVERIFIABLE);
  }
}

export const PDF_READ_LIMITS = {
  /** A resume longer than this is refused rather than read. */
  MAX_PAGES: 20,
  /** Stops a file that keeps PDF.js busy; the processor child is also killable. */
  TIMEOUT_MS: 20_000,
  MAX_ANNOTATIONS_PER_PAGE: 20,
  MAX_LINK_URLS: 40,
} as const;

interface PdfTextItem {
  str?: string;
  hasEOL?: boolean;
  transform?: number[];
}

interface PdfJsAnnotation {
  subtype?: string;
  url?: unknown;
}

interface PdfJsModule {
  getDocument(options: Record<string, unknown>): {
    promise: Promise<{
      numPages: number;
      getPage(index: number): Promise<{
        getTextContent(): Promise<{ items: PdfTextItem[] }>;
        getAnnotations(): Promise<PdfJsAnnotation[]>;
        cleanup(): void;
      }>;
    }>;
    destroy(): Promise<void>;
  };
}

/** One line per visual line: PDF.js gives runs, with a y position and an end-of-line flag. */
export function pdfItemsToText(items: readonly PdfTextItem[]): string {
  let text = '';
  let lastY: number | undefined;
  for (const item of items) {
    if (typeof item.str !== 'string') continue;
    const y = item.transform?.[5];
    if (lastY !== undefined && y !== undefined && Math.abs(y - lastY) > 2 && !text.endsWith('\n')) {
      text += '\n';
    }
    text += item.str;
    if (item.hasEOL && !text.endsWith('\n')) text += '\n';
    if (y !== undefined) lastY = y;
  }
  return text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n');
}

/**
 * The text of every page, read with PDF.js (no script evaluation, no fonts
 * loaded, no network). The loading task is always destroyed, so a failed or
 * slow read never leaves a document or worker behind.
 */
async function readPdf(buffer: Buffer): Promise<{ text: string; links?: ResumeLinks }> {
  const pdfjs = unwrap<PdfJsModule>(await import('pdfjs-dist/legacy/build/pdf.mjs'));
  // PDF.js takes ownership of (and may detach) the array it is given.
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    isEvalSupported: false,
    disableFontFace: true,
    useSystemFonts: false,
    enableXfa: false,
    disableAutoFetch: true,
    disableStream: true,
    stopAtErrors: true,
    verbosity: 0,
  });
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), PDF_READ_LIMITS.TIMEOUT_MS);
  });
  try {
    return await Promise.race([
      (async () => {
        const document = await loadingTask.promise;
        if (document.numPages < 1) throw new BadRequestException(RESUME_MESSAGES.NO_TEXT);
        if (document.numPages > PDF_READ_LIMITS.MAX_PAGES) {
          throw new BadRequestException(RESUME_MESSAGES.PDF_TOO_MANY_PAGES);
        }
        const pages: string[] = [];
        const annotationUrls: string[] = [];
        for (let index = 1; index <= document.numPages; index += 1) {
          const page = await document.getPage(index);
          const content = await page.getTextContent();
          pages.push(pdfItemsToText(content.items));
          if (annotationUrls.length < PDF_READ_LIMITS.MAX_LINK_URLS) {
            let annotations: readonly PdfJsAnnotation[] = [];
            try {
              annotations = await page.getAnnotations();
            } catch {
              annotations = [];
            }
            const limit = Math.min(
              annotations.length,
              PDF_READ_LIMITS.MAX_ANNOTATIONS_PER_PAGE,
              PDF_READ_LIMITS.MAX_LINK_URLS - annotationUrls.length,
            );
            for (let position = 0; position < limit; position += 1) {
              const annotation = annotations[position];
              if (annotation?.subtype !== 'Link' || typeof annotation.url !== 'string') continue;
              if (annotation.url.trim()) annotationUrls.push(annotation.url);
            }
          }
          page.cleanup();
        }
        const links: ResumeLinks = {};
        for (const url of annotationUrls) {
          const link = normaliseAnnotationLink(url);
          if (!link || links[link.kind]) continue;
          links[link.kind] = link.url;
        }
        return {
          text: pages.join('\n\n'),
          ...(Object.keys(links).length ? { links } : {}),
        };
      })(),
      timeout,
    ]);
  } catch (error) {
    if (error instanceof BadRequestException) throw error;
    const name = (error as { name?: string } | null)?.name;
    if (name === 'PasswordException') throw new BadRequestException(RESUME_MESSAGES.PDF_ENCRYPTED);
    throw new BadRequestException(RESUME_MESSAGES.UNREADABLE);
  } finally {
    clearTimeout(timer);
    await loadingTask.destroy().catch(() => undefined);
  }
}

/**
 * The plain text of a PDF or .docx resume, and the kind it really is.
 *
 * The upload guard decides the kind in the same pass that decides whether the
 * file is acceptable, so a caller never has to classify the file twice or
 * guess. Throws a 400 with a clear message.
 */
export async function extractResumeText(
  file: UploadedResume | undefined,
): Promise<ExtractedResumeText> {
  if (!file) throw new BadRequestException(RESUME_MESSAGES.MISSING);
  if (file.size === 0 || file.buffer.length === 0) {
    throw new BadRequestException(RESUME_MESSAGES.EMPTY);
  }
  if (file.size > RESUME_UPLOAD.MAX_BYTES || file.buffer.length > RESUME_UPLOAD.MAX_BYTES) {
    throw new PayloadTooLargeException(RESUME_MESSAGES.TOO_LARGE);
  }

  // The guard decides what the file is; only a file it accepted is read.
  const kind = await inspectResume(file);
  if (kind === 'pdf') {
    await inspectResumePdf(file.buffer);
    const { text, links } = await readPdf(file.buffer);
    if (!text.trim()) throw new BadRequestException(RESUME_MESSAGES.NO_TEXT);
    return { text, kind, ...(links ? { links } : {}) };
  }

  let text: string;
  try {
    text = await readDocx(file.buffer);
  } catch {
    throw new BadRequestException(RESUME_MESSAGES.UNREADABLE);
  }

  if (!text.trim()) throw new BadRequestException(RESUME_MESSAGES.NO_TEXT);
  return { text, kind };
}
