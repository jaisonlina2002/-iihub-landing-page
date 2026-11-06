import { open } from 'node:fs/promises';

import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';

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

export type AttachmentKind = 'pdf' | 'docx' | 'pptx' | 'xlsx' | 'png' | 'jpg' | 'webp' | 'zip';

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
};

export const ATTACHMENT_MESSAGES = {
  MISSING: 'Choose a file to upload.',
  EMPTY: 'That file is empty.',
  TOO_LARGE: 'Files can be up to 50 MB.',
  BAD_NAME: 'That file name is not valid. Rename the file and try again.',
  UNSUPPORTED:
    'Upload a PDF, Word (.docx), PowerPoint (.pptx), Excel (.xlsx), PNG, JPG, WEBP or ZIP file.',
  CONTENT_MISMATCH:
    'The file does not match its type. Save it again in a supported format and re-upload.',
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

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const ZIP_LOCAL_HEADER = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const ZIP_EMPTY_ARCHIVE = Buffer.from([0x50, 0x4b, 0x05, 0x06]);

/** The folder every Office Open XML file of that kind contains. */
const OOXML_PART: Partial<Record<AttachmentKind, string>> = {
  docx: 'word/',
  pptx: 'ppt/',
  xlsx: 'xl/',
};

/** How much of the start and end of a file is read to check its content. */
export const SNIFF_HEAD_BYTES = 16;
export const SNIFF_TAIL_BYTES = 256 * 1024;

/**
 * Does the content really look like `kind`? `head` is the first bytes of the
 * file; `tail` its last bytes, where a ZIP keeps its central directory (the
 * list of entry names), so an Office file can be told apart from any ZIP.
 */
export function contentMatches(kind: AttachmentKind, head: Buffer, tail: Buffer): boolean {
  const startsWith = (signature: Buffer) =>
    head.length >= signature.length && head.subarray(0, signature.length).equals(signature);

  switch (kind) {
    case 'pdf':
      return head.subarray(0, 5).toString('latin1') === '%PDF-';
    case 'png':
      return startsWith(PNG_SIGNATURE);
    case 'jpg':
      return head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    case 'webp':
      // RIFF….WEBP: "RIFF" at 0, "WEBP" at 8 (the size sits between them).
      return (
        head.length >= 12 &&
        head.subarray(0, 4).toString('latin1') === 'RIFF' &&
        head.subarray(8, 12).toString('latin1') === 'WEBP'
      );
    case 'zip':
      return startsWith(ZIP_LOCAL_HEADER) || startsWith(ZIP_EMPTY_ARCHIVE);
    default:
      return (
        startsWith(ZIP_LOCAL_HEADER) &&
        tail.includes('[Content_Types].xml') &&
        tail.includes(OOXML_PART[kind] as string)
      );
  }
}

async function readHeadAndTail(filePath: string, size: number): Promise<{ head: Buffer; tail: Buffer }> {
  const handle = await open(filePath, 'r');
  try {
    const head = Buffer.alloc(Math.min(SNIFF_HEAD_BYTES, size));
    await handle.read(head, 0, head.length, 0);
    const tailLength = Math.min(SNIFF_TAIL_BYTES, size);
    const tail = Buffer.alloc(tailLength);
    await handle.read(tail, 0, tailLength, size - tailLength);
    return { head, tail };
  } finally {
    await handle.close();
  }
}

/**
 * Server-side validation of an upload. Name, extension, declared type and the
 * actual bytes are each checked; none of them alone decides what a file is.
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

  const { head, tail } = await readHeadAndTail(file.path, file.size);
  if (!contentMatches(kind, head, tail)) {
    throw new BadRequestException(ATTACHMENT_MESSAGES.CONTENT_MISMATCH);
  }

  return {
    kind,
    fileName,
    contentType: ATTACHMENT_KINDS[kind].contentType,
    sizeBytes: file.size,
  };
}
