import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';

import { ATTACHMENT_GUARD_RULES, UploadGuard } from '../../../media-service/media/upload-guard';

/**
 * Attachment rules. The allowlist and the 50 MB limit are TC_POST_007
 * (IIHUB_Test_Cases_v4.xlsx): "File types: PDF, DOCX, PPTX, XLSX, PNG, JPG,
 * ZIP; Max 50MB", executables (.exe, .sh, .bat) refused. WEBP flyer images
 * were added with the create-flow upgrade (the spec's flattened image
 * flyers); change the list only together with that test case.
 */
export const ATTACHMENT_UPLOAD = {
  /** The multipart field the file arrives in. */
  FIELD: 'file',
  MAX_BYTES: 50 * 1024 * 1024,
} as const;

export type AttachmentKind = 'pdf' | 'docx' | 'pptx' | 'xlsx' | 'png' | 'jpg' | 'webp' | 'zip' | 'csv';

interface KindRule {
  extensions: readonly string[];
  /** Content-Type values a browser may declare for this kind. */
  declaredTypes: readonly string[];
  /** What the file is stored and served as - never the client's value. */
  contentType: string;
}

export const ATTACHMENT_KINDS: Record<AttachmentKind, KindRule> = {
  pdf: {
    extensions: ['pdf'],
    // Browsers disagree on the declared type for PDFs (empty, x-pdf,
    // force-download, generic octet-stream); the %PDF content sniff is the
    // real authority, so every variant passes the declaration check.
    declaredTypes: [
      'application/pdf',
      'application/x-pdf',
      'application/force-download',
      'application/octet-stream',
      '',
    ],
    contentType: 'application/pdf',
  },
  docx: {
    extensions: ['docx'],
    declaredTypes: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  },
  pptx: {
    extensions: ['pptx'],
    declaredTypes: ['application/vnd.openxmlformats-officedocument.presentationml.presentation'],
    contentType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  },
  xlsx: {
    extensions: ['xlsx'],
    declaredTypes: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  },
  png: { extensions: ['png'], declaredTypes: ['image/png'], contentType: 'image/png' },
  jpg: { extensions: ['jpg', 'jpeg'], declaredTypes: ['image/jpeg'], contentType: 'image/jpeg' },
  webp: { extensions: ['webp'], declaredTypes: ['image/webp'], contentType: 'image/webp' },
  zip: {
    extensions: ['zip'],
    // Windows browsers declare ZIPs as x-zip-compressed.
    declaredTypes: ['application/zip', 'application/x-zip-compressed'],
    contentType: 'application/zip',
  },
  // Served as text/csv, always as a download (Content-Disposition: attachment)
  // with nosniff, never shown inline.
  csv: {
    extensions: ['csv'],
    declaredTypes: ['text/csv', 'application/vnd.ms-excel', 'text/plain', 'application/csv', 'text/x-csv', ''],
    contentType: 'text/csv',
  },
};

export const ATTACHMENT_MESSAGES = {
  MISSING: 'Choose a file to upload.',
  EMPTY: 'That file is empty.',
  TOO_LARGE: 'Files can be up to 50 MB.',
  BAD_NAME: 'That file name is not valid. Rename the file and try again.',
  UNSUPPORTED:
    'Upload a PDF, Word (.docx), PowerPoint (.pptx), Excel (.xlsx), CSV, PNG, JPG, WEBP or ZIP file.',
  CONTENT_MISMATCH:
    'The file does not match its type. Save it again in a supported format and re-upload.',
  UNSAFE_CONTENT:
    'This file contains content this service will not accept.',
  UNSAFE_ARCHIVE:
    'This archive contains files this service will not accept.',
} as const;

/** The file as multer hands it over (disk storage). */
export interface IncomingFile {
  originalname: string;
  mimetype: string;
  size: number;
  path: string;
}

export interface InspectedFile {
  kind: AttachmentKind;
  fileName: string;
  contentType: string;
  sizeBytes: number;
}

const FILE_NAME_MAX = 255;

/**
 * A display name only - it is stored in post_attachments.file_name and used
 * in Content-Disposition, never as a path. Keeps the last path segment, drops
 * control characters and caps the length while keeping the extension.
 */
export function safeDisplayName(original: string): string | null {
  const lastSegment = original.split(/[\\/]/).pop() ?? '';
  // eslint-disable-next-line no-control-regex
  const cleaned = lastSegment.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!cleaned || /^\.+$/.test(cleaned)) return null;
  if (cleaned.length <= FILE_NAME_MAX) return cleaned;

  const extension = cleaned.slice(cleaned.lastIndexOf('.'));
  return extension.length < 20
    ? cleaned.slice(0, FILE_NAME_MAX - extension.length) + extension
    : cleaned.slice(0, FILE_NAME_MAX);
}

/** The text after the last dot, lower-cased; '' for no extension or a leading-dot name. */
export function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot > 0 ? fileName.slice(dot + 1).toLowerCase() : '';
}

export function kindForExtension(extension: string): AttachmentKind | null {
  const match = (Object.keys(ATTACHMENT_KINDS) as AttachmentKind[]).find((kind) =>
    ATTACHMENT_KINDS[kind].extensions.includes(extension),
  );
  return match ?? null;
}

/**
 * Server-side validation of an upload. Name, extension, declared type and the
 * actual bytes are each checked; none of them alone decides what a file is.
 *
 * The content check itself belongs to the upload guard, which is the one
 * authority on what a file IS: it matches the magic bytes against the
 * allow-list, refuses the payloads that carry attack surface (script code in
 * an image, a PE executable, a PDF with JavaScript or an OpenAction), and
 * opens an archive to judge what it carries.
 *
 * Throws a 400 (or 413) with a client-safe message.
 */
export async function inspectUpload(file: IncomingFile | undefined): Promise<InspectedFile> {
  if (!file) throw new BadRequestException(ATTACHMENT_MESSAGES.MISSING);
  if (file.size === 0) throw new BadRequestException(ATTACHMENT_MESSAGES.EMPTY);
  // multer already refuses larger bodies; this keeps the rule true even if
  // the upload layer is ever configured differently.
  if (file.size > ATTACHMENT_UPLOAD.MAX_BYTES) {
    throw new PayloadTooLargeException(ATTACHMENT_MESSAGES.TOO_LARGE);
  }

  const fileName = safeDisplayName(file.originalname);
  if (!fileName) throw new BadRequestException(ATTACHMENT_MESSAGES.BAD_NAME);

  const kind = kindForExtension(extensionOf(fileName));
  if (!kind) throw new BadRequestException(ATTACHMENT_MESSAGES.UNSUPPORTED);

  const declared = file.mimetype.split(';')[0].trim().toLowerCase();
  if (!ATTACHMENT_KINDS[kind].declaredTypes.includes(declared)) {
    throw new BadRequestException(ATTACHMENT_MESSAGES.UNSUPPORTED);
  }

  // The name handed to the guard is the one already reduced to a display
  // name; the guard's own name rules then protect the name it generates.
  const result = await new UploadGuard(ATTACHMENT_GUARD_RULES).guard({
    filename: fileName,
    declaredMime: declared,
    path: file.path,
  });

  if (!result.ok) {
    switch (result.code) {
      case 'hostile-payload':
        throw new BadRequestException(ATTACHMENT_MESSAGES.UNSAFE_CONTENT);
      case 'unsafe-archive':
        throw new BadRequestException(ATTACHMENT_MESSAGES.UNSAFE_ARCHIVE);
      case 'unsafe-name':
      case 'no-name':
        throw new BadRequestException(ATTACHMENT_MESSAGES.BAD_NAME);
      case 'too-large':
        throw new PayloadTooLargeException(ATTACHMENT_MESSAGES.TOO_LARGE);
      case 'empty':
        throw new BadRequestException(ATTACHMENT_MESSAGES.EMPTY);
      default:
        throw new BadRequestException(ATTACHMENT_MESSAGES.CONTENT_MISMATCH);
    }
  }

  // The extension and the content must agree on the kind: a .docx that is
  // really a spreadsheet, or a .png that is really a PDF, is a refusal.
  if (result.kind !== kind) {
    throw new BadRequestException(ATTACHMENT_MESSAGES.CONTENT_MISMATCH);
  }

  return {
    kind,
    fileName,
    contentType: result.mime,
    sizeBytes: file.size,
  };
}
