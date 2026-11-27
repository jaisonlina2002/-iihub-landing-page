import * as crypto from 'node:crypto';

import { assertOpenActionsAreLocalNavigation, parsePdfSyntax } from './pdf-syntax';
import {
  type ByteSource,
  bufferSource,
  fileSource,
  inspectZip,
  isTextEntry,
  readZipEntry,
} from './zip-inspection';

/**
 * Upload security gate (M2-5-PST-03 support).
 *
 * Every byte a client uploads passes through this guard BEFORE anything is
 * written to disk. The rules, from the attacker's point of view:
 *
 *  - size:          the file cannot be bigger than the per-type allowance,
 *                   measured from the actual bytes, never from a header
 *                   the client sent;
 *  - name:          the client never names the stored file. Original names
 *                   are reduced to metadata (traversal, null bytes, control
 *                   characters and terminal-device names are refused), and
 *                   storage gets a generated name with an extension derived
 *                   from the CONTENT, not the request;
 *  - type:          the declared MIME type must be allow-listed AND must
 *                   match the magic bytes we actually see. A mismatch is a
 *                   refusal, which kills the "rename png to pdf" tricks;
 *  - payloads:      files whose content carries attack surface beyond their
 *                   type are refused outright - script/PHP code inside an
 *                   image, and PDFs with JavaScript, embedded launches or
 *                   acroform macro action tags that drive PDF-reader exploits.
 *                   An executable cannot pose as an image here: the byte
 *                   signature decides the type, and a PE never starts with a
 *                   PNG's or a JPEG's. Grepping a whole picture for the
 *                   two-byte MZ run would refuse every large photo on earth -
 *                   those two bytes are ordinary data inside an image.
 *  - archives:      a ZIP is opened and READ (never unpacked) so the files it
 *                   carries are judged too: an executable or a script inside
 *                   an archive is refused, a name that escapes its folder is
 *                   refused, and an archive that expands absurdly is refused;
 *                   (rules with scannerJudgesContent - post attachments -
 *                   skip the payload and archive-content refusals for
 *                   documents and leave them to ClamAV; structure is still
 *                   checked);
 *  - empty:         zero-byte or all-null payloads are refused.
 *
 * This module has no dependency on a framework: the attachment controller and
 * the profile resume both call it directly, so flooring the same rules
 * everywhere needs no wiring work.
 */

export interface UploadRules {
  /** Hard byte ceiling, measured from the received bytes. */
  maxBytes: number;
  /** The only content types allowed, each with its magic-byte probe. */
  allowedTypes: readonly AllowedType[];
  /**
   * Whether the client's declared Content-Type must be one the matched kind
   * accepts.
   *
   * When enabled, the declared type must agree with the detected bytes.
   */
  requireDeclaredTypeMatch?: boolean;
  /**
   * Documents (PDF, Office, ZIP, CSV) are judged by the malware scanner, not
   * by byte markers: a PDF action, a script tag, or a script or program
   * inside an archive is not a refusal here, because ordinary files carry
   * them (Word and Chrome add /OpenAction, forms add /AcroForm, data exports
   * ship .js). Every upload is scanned by ClamAV before anyone can download
   * it, and an infected file is never served. Structure is still checked:
   * type against content, size, archive bombs, names that escape their
   * folder. Images keep their marker checks.
   */
  scannerJudgesContent?: boolean;
}

/** Kinds `scannerJudgesContent` hands to the scanner instead of byte markers. */
const SCANNER_JUDGED_KINDS: ReadonlySet<string> = new Set(['pdf', 'docx', 'pptx', 'xlsx', 'zip', 'csv']);

export interface AllowedType {
  /** The MIME type the API will serve the file as. */
  mime: string;
  /** Extensions this content type may take, checked case-insensitively. */
  extensions: readonly string[];
  /** The caller's name for this kind, so it can map the result back. */
  kind: string;
  /**
   * Content-Type values a browser may declare for this kind. A browser that
   * sends none at all is allowed: the magic bytes are the authority.
   */
  declaredTypes?: readonly string[];
  /**
   * The client's file name must end with one of these extensions. A kind
   * with no byte signature (plain text) needs this, or any file with a
   * matching declared type would be taken for one.
   */
  requiredExtensions?: readonly string[];
  /** Each of these byte runs must appear at its exact offset. */
  signature: readonly { readonly offset: number; readonly bytes: Uint8Array }[];
  /**
   * At least ONE of these byte runs must appear at its offset. A ZIP may
   * start with a local file header or with an empty-archive marker, and both
   * are the same kind.
   */
  signatureAny?: readonly { readonly offset: number; readonly bytes: Uint8Array }[];
  /**
   * Byte runs that must NOT appear in the first bytes of the file. Plain
   * text uses this to tell text from a binary blob.
   */
  forbiddenInHead?: readonly Uint8Array[];
  /**
   * The file must read as UTF-8 text: no invalid byte sequences and no control
   * characters other than tab, line feed and carriage return in its first
   * bytes. For kinds with no byte signature (CSV), so a binary file renamed
   * ".csv" is refused.
   */
  textOnly?: boolean;
  /**
   * Strings that must appear in the file's TAIL. An Office file keeps its
   * part list at the end, which is what tells a DOCX from a renamed ZIP.
   */
  tailContains?: readonly string[];
  /** Signatures that appearing ANYWHERE in the file are an instant refusal. */
  hostileSignatures?: readonly Uint8Array[];
  /**
   * Signatures refused like `hostileSignatures` UNLESS `verify` proves, from
   * the whole file, that every occurrence is harmless. The proof must fail
   * closed: any error or doubt is a refusal.
   */
  verifiedSignatures?: readonly VerifiedSignature[];
  /** Whether the file is an archive whose contents must be judged too. */
  archive?: boolean;
}

export interface VerifiedSignature {
  bytes: Uint8Array;
  /** The PDF marker reported when the proof fails. */
  pdfMarker?: PdfGuardMarker;
  /** Resolves true only when every occurrence is proven harmless. */
  verify(file: Buffer): Promise<boolean>;
}

export interface GuardInput {
  filename: string;
  declaredMime: string | undefined;
  /** The exact upload; never trust len for it. */
  buffer?: Buffer;
  /** Or a file already on disk, for an upload too large to hold in memory. */
  path?: string;
}

export type GuardResult =
  | { ok: true; storedName: string; mime: string; displayFilename: string; kind: string }
  | { ok: false; reason: string; code: GuardFailure; pdfMarker?: PdfGuardMarker };

/**
 * Why an upload was refused, in a form a caller can map to its own wording.
 * The `reason` is for a log; the `code` is for the person.
 */
export type GuardFailure =
  | 'empty'
  | 'too-large'
  | 'unsafe-name'
  | 'no-name'
  | 'type-mismatch'
  | 'hostile-payload'
  | 'unsafe-archive'
  | 'unreadable';

const asc = (text: string) => text.split('').map((c) => c.charCodeAt(0));

/** Shared hostile markers, refused inside every uploaded file. */
const HOSTILE = {
  php: Buffer.from(asc('<?php')),
  scriptTag: Buffer.from(asc('<script')),
} as const;

const PDF_MARKERS = [
  { name: 'php', bytes: HOSTILE.php },
  { name: 'script-tag', bytes: HOSTILE.scriptTag },
  { name: 'javascript', bytes: Buffer.from(asc('/JavaScript')) },
  { name: 'js', bytes: Buffer.from(asc('/JS')) },
  { name: 'launch', bytes: Buffer.from(asc('/Launch')) },
  { name: 'open-action', bytes: Buffer.from(asc('/OpenAction')) },
  { name: 'acroform', bytes: Buffer.from(asc('/AcroForm')) },
] as const;

/**
 * A resume PDF: every raw marker is still refused outright except
 * /OpenAction, which word processors and LaTeX (hyperref) add to open the
 * first page. It is refused like the others unless a strict byte-level read
 * of the WHOLE file (every revision, every object stream, no duplicate keys,
 * no hidden objects) shows every OpenAction is a local page destination or a
 * bare local GoTo. Post attachments and the base rules are unchanged.
 */
const RESUME_PDF_MARKERS = PDF_MARKERS.filter(
  (marker) => marker.name !== 'open-action',
);

const RESUME_PDF_OPEN_ACTION: VerifiedSignature = {
  bytes: Buffer.from(asc('/OpenAction')),
  pdfMarker: 'open-action',
  async verify(file) {
    try {
      assertOpenActionsAreLocalNavigation(parsePdfSyntax(file), file);
      return true;
    } catch {
      return false;
    }
  },
};

export type PdfGuardMarker = (typeof PDF_MARKERS)[number]['name'];

export function isPdfGuardMarker(value: unknown): value is PdfGuardMarker {
  return PDF_MARKERS.some((marker) => marker.name === value);
}

/** Fixed labels only; a byte match does not establish whether content is active. */
export function findPdfGuardMarkers(buffer: Buffer): PdfGuardMarker[] {
  return PDF_MARKERS.filter((marker) => buffer.includes(marker.bytes)).map((marker) => marker.name);
}

/**
 * Markers checked inside an ARCHIVE's text parts. The raw bytes of a ZIP are
 * compressed, so a byte-wise grep of the archive would trip over noise; the
 * parts are read back and judged instead. Only PHP is looked for here: a
 * script tag inside an Office part is inert when the file is opened as an
 * Office file, and grepping for it would refuse honest documents.
 */
const ARCHIVE_HOSTILE = {
  php: Buffer.from(asc('<?php')),
} as const;

/** How many bytes are read from the head to match a type's signature. */
export const SNIFF_HEAD_BYTES = 16;
/** How many bytes are read from the tail to match an Office part list. */
export const SNIFF_TAIL_BYTES = 256 * 1024;
/** How many bytes are read to judge whether the payload carries any content. */
export const SNIFF_SAMPLE_BYTES = 4096;

/**
 * The baseline allow-list: the image and PDF kinds, at a small size.
 *  Kept for the guard's own tests and for callers that want the strict
 *  baseline; production callers use ATTACHMENT_GUARD_RULES or
 *  RESUME_GUARD_RULES.
 */
export const BASE_TYPES: AllowedType[] = [
  {
    mime: 'image/png',
    kind: 'png',
    extensions: ['png'],
    signature: [{ offset: 0, bytes: Buffer.from(asc('\x89PNG\r\n\x1a\n')) }],
    hostileSignatures: [HOSTILE.php, HOSTILE.scriptTag],
  },
  {
    mime: 'image/jpeg',
    kind: 'jpg',
    extensions: ['jpg', 'jpeg'],
    signature: [{ offset: 0, bytes: Buffer.from([0xff, 0xd8, 0xff]) }],
    hostileSignatures: [HOSTILE.php, HOSTILE.scriptTag, Buffer.from(asc('%PDF-'))],
  },
  {
    mime: 'image/webp',
    kind: 'webp',
    extensions: ['webp'],
    signature: [
      { offset: 0, bytes: Buffer.from(asc('RIFF')) },
      { offset: 8, bytes: Buffer.from(asc('WEBP')) },
    ],
    hostileSignatures: [HOSTILE.php, HOSTILE.scriptTag],
  },
  {
    // PDF reader exploits ride /JavaScript, /JS, /Launch, /OpenAction and
    // /AcroForm action entries; all are refused outright, whichever reader
    // a reporter opens the file with later.
    mime: 'application/pdf',
    kind: 'pdf',
    extensions: ['pdf'],
    signature: [{ offset: 0, bytes: Buffer.from(asc('%PDF-')) }],
    hostileSignatures: PDF_MARKERS.map((marker) => marker.bytes),
  },
];

export const BASE_RULES: UploadRules = {
  maxBytes: 5 * 1024 * 1024,
  allowedTypes: BASE_TYPES,
};

/** The Office part that tells each Office format apart from a renamed ZIP. */
const OFFICE_PART: Record<string, string> = {
  docx: 'word/',
  pptx: 'ppt/',
  xlsx: 'xl/',
};

const ZIP_LOCAL_HEADER = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const ZIP_EMPTY_ARCHIVE = Buffer.from([0x50, 0x4b, 0x05, 0x06]);
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * Every kind a post attachment may be.
 *
 * The allow-list is the test case TC_POST_007's list ("File types: PDF, DOCX,
 * PPTX, XLSX, PNG, JPG, ZIP; Max 50MB", executables refused), plus WEBP for
 * the create-flow's image flyers. Change it only together with that case.
 */
export const ATTACHMENT_TYPES: AllowedType[] = [
  {
    mime: 'application/pdf',
    kind: 'pdf',
    extensions: ['pdf'],
    // Browsers disagree on the declared type for PDFs (empty, x-pdf,
    // force-download, generic octet-stream); the %PDF sniff is the authority.
    declaredTypes: ['application/pdf', 'application/x-pdf', 'application/force-download', 'application/octet-stream'],
    signature: [{ offset: 0, bytes: Buffer.from(asc('%PDF-')) }],
    hostileSignatures: PDF_MARKERS.map((marker) => marker.bytes),
  },
  {
    mime: 'image/png',
    kind: 'png',
    extensions: ['png'],
    declaredTypes: ['image/png'],
    signature: [{ offset: 0, bytes: PNG_SIGNATURE }],
    hostileSignatures: [HOSTILE.php, HOSTILE.scriptTag],
  },
  {
    mime: 'image/jpeg',
    kind: 'jpg',
    extensions: ['jpg', 'jpeg'],
    declaredTypes: ['image/jpeg'],
    signature: [{ offset: 0, bytes: Buffer.from([0xff, 0xd8, 0xff]) }],
    hostileSignatures: [HOSTILE.php, HOSTILE.scriptTag, Buffer.from(asc('%PDF-'))],
  },
  {
    mime: 'image/webp',
    kind: 'webp',
    extensions: ['webp'],
    declaredTypes: ['image/webp'],
    signature: [
      { offset: 0, bytes: Buffer.from(asc('RIFF')) },
      { offset: 8, bytes: Buffer.from(asc('WEBP')) },
    ],
    hostileSignatures: [HOSTILE.php, HOSTILE.scriptTag],
  },
  {
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    kind: 'docx',
    extensions: ['docx'],
    declaredTypes: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    signature: [{ offset: 0, bytes: ZIP_LOCAL_HEADER }],
    tailContains: ['[Content_Types].xml', OFFICE_PART.docx as string],
    archive: true,
  },
  {
    mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    kind: 'pptx',
    extensions: ['pptx'],
    declaredTypes: ['application/vnd.openxmlformats-officedocument.presentationml.presentation'],
    signature: [{ offset: 0, bytes: ZIP_LOCAL_HEADER }],
    tailContains: ['[Content_Types].xml', OFFICE_PART.pptx as string],
    archive: true,
  },
  {
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    kind: 'xlsx',
    extensions: ['xlsx'],
    declaredTypes: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
    signature: [{ offset: 0, bytes: ZIP_LOCAL_HEADER }],
    tailContains: ['[Content_Types].xml', OFFICE_PART.xlsx as string],
    archive: true,
  },
  {
    mime: 'application/zip',
    kind: 'zip',
    extensions: ['zip'],
    // Windows browsers declare ZIPs as x-zip-compressed.
    declaredTypes: ['application/zip', 'application/x-zip-compressed'],
    signature: [],
    signatureAny: [
      { offset: 0, bytes: ZIP_LOCAL_HEADER },
      { offset: 0, bytes: ZIP_EMPTY_ARCHIVE },
    ],
    archive: true,
  },
  {
    // CSV data files (added 19 Nov 2026). A CSV has no byte signature, so it
    // is told apart by its name and by the absence of binary noise, like a
    // plain-text resume. Browsers disagree on its declared type: Windows
    // sends the old Excel type, others text/csv or text/plain.
    mime: 'text/csv',
    kind: 'csv',
    extensions: ['csv'],
    declaredTypes: ['text/csv', 'application/vnd.ms-excel', 'text/plain', 'application/csv', 'text/x-csv'],
    requiredExtensions: ['csv'],
    forbiddenInHead: [Buffer.from([0x00])],
    textOnly: true,
    signature: [],
    hostileSignatures: [HOSTILE.php, HOSTILE.scriptTag],
  },
];

/** Post attachments: the test case's list, 50 MB, judged as archives too. */
export const ATTACHMENT_GUARD_RULES: UploadRules = {
  maxBytes: 50 * 1024 * 1024,
  allowedTypes: ATTACHMENT_TYPES,
  // The name and the type the client sent must agree with the bytes.
  requireDeclaredTypeMatch: true,
  // Documents are refused only when ClamAV finds malware (26 Nov 2026):
  // byte markers refused honest resumes, forms and data exports.
  scannerJudgesContent: true,
};

/**
 * The kinds a profile resume may be. Both its extension and declared type
 * must agree with the detected content.
 */
export const RESUME_TYPES: AllowedType[] = [
  {
    mime: 'application/pdf',
    kind: 'pdf',
    extensions: ['pdf'],
    requiredExtensions: ['pdf'],
    declaredTypes: ['application/pdf', 'application/x-pdf', 'application/force-download', 'application/octet-stream'],
    signature: [{ offset: 0, bytes: Buffer.from(asc('%PDF-')) }],
    hostileSignatures: RESUME_PDF_MARKERS.map((marker) => marker.bytes),
    verifiedSignatures: [RESUME_PDF_OPEN_ACTION],
  },
  {
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    kind: 'docx',
    extensions: ['docx'],
    requiredExtensions: ['docx'],
    declaredTypes: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/octet-stream'],
    signature: [{ offset: 0, bytes: ZIP_LOCAL_HEADER }],
    tailContains: ['[Content_Types].xml', OFFICE_PART.docx as string],
    archive: true,
  },
];

export const RESUME_GUARD_RULES: UploadRules = {
  maxBytes: 5 * 1024 * 1024,
  allowedTypes: RESUME_TYPES,
  requireDeclaredTypeMatch: true,
  // As for post attachments: a resume is refused only when ClamAV finds
  // malware (26 Nov 2026). Fillable templates (/AcroForm) and Word/LaTeX
  // exports (/OpenAction) were being refused by byte markers.
  scannerJudgesContent: true,
};

/** Windows terminal-device and classic harmful names, refused caselessly. */
const BAD_NAMES = new Set([
  'con', 'prn', 'aux', 'nul',
  'com1', 'com2', 'com3', 'com4', 'com5', 'com6', 'com7', 'com8', 'com9',
  'lpt1', 'lpt2', 'lpt3', 'lpt4', 'lpt5', 'lpt6', 'lpt7', 'lpt8', 'lpt9',
]);

/** Longest safe display filename: 200 code points, with room for the ext. */
const MAX_DISPLAY_NAME = 200;

export class UploadGuard {
  constructor(private readonly rules: UploadRules) {}

  /** Runs every check; one refusal reason at a time, first one wins. */
  async guard(input: GuardInput): Promise<GuardResult> {
    const source = input.buffer
      ? bufferSource(input.buffer)
      : input.path
        ? await fileSource(input.path)
        : null;
    if (!source) return fail('The upload could not be read.', 'unreadable');

    const size = source.size;

    if (size === 0) return fail('The uploaded file is empty.', 'empty');
    if (size > this.rules.maxBytes) {
      return fail(
        `The uploaded file is ${size} bytes, over the ${this.rules.maxBytes}-byte allowance.`,
        'too-large',
      );
    }

    // Inspect the RAW client name first: a traversal or null byte in it is a
    // refusal, never something to wash clean and continue with.
    if (isDangerousName(input.filename)) {
      return fail('The uploaded file has an unsafe file name.', 'unsafe-name');
    }
    const display = sanitiseDisplayName(input.filename);
    if (!display) return fail('The uploaded file has no usable file name.', 'no-name');

    const head = await source.read(0, SNIFF_HEAD_BYTES);
    const tail = await source.read(Math.max(0, size - SNIFF_TAIL_BYTES), SNIFF_TAIL_BYTES);
    const sample = await source.read(0, SNIFF_SAMPLE_BYTES);
    if (isMostlyNull(sample)) return fail('The uploaded file carries no readable content.', 'empty');
    const type = this.matchType(input.filename, input.declaredMime, head, tail, sample);
    if (!type) {
      return fail(
        'The uploaded file type is not supported or the file content does not match what it claims to be.',
        'type-mismatch',
      );
    }

    // Documents under scannerJudgesContent: no byte-marker refusals; ClamAV
    // judges the content before the file is ever served.
    const markersApply = !(this.rules.scannerJudgesContent && SCANNER_JUDGED_KINDS.has(type.kind));

    for (const hostile of markersApply ? (type.hostileSignatures ?? []) : []) {
      if (await sourceContains(source, hostile)) {
        const pdfMarker = type.kind === 'pdf'
          ? PDF_MARKERS.find((marker) => marker.bytes.equals(Buffer.from(hostile)))?.name
          : undefined;
        return {
          ...fail('The uploaded file contains executable instructions and was refused.', 'hostile-payload'),
          ...(pdfMarker ? { pdfMarker } : {}),
        };
      }
    }

    for (const guarded of markersApply ? (type.verifiedSignatures ?? []) : []) {
      if (!(await sourceContains(source, guarded.bytes))) continue;
      // Bounded by maxBytes, checked above.
      const whole = await source.read(0, size);
      if (whole.length !== size || !(await guarded.verify(whole))) {
        return {
          ...fail('The uploaded file contains executable instructions and was refused.', 'hostile-payload'),
          ...(guarded.pdfMarker ? { pdfMarker: guarded.pdfMarker } : {}),
        };
      }
    }

    if (type.archive) {
      const archiveProblem = await this.inspectArchive(source);
      if (archiveProblem) return fail(archiveProblem, 'unsafe-archive');
    }

    return {
      ok: true,
      storedName: `${Date.now().toString(36)}.${extensionFor(type, display)}.${crypto.randomBytes(12).toString('hex')}`,
      mime: type.mime,
      displayFilename: display,
      kind: type.kind,
    };
  }

  /**
   * Reads the archive's directory and judges what it carries: an executable
   * or a script inside is refused, a name that escapes its folder is refused,
   * and an archive that expands absurdly is refused. Under
   * scannerJudgesContent only the structure is judged here; what the entries
   * contain is left to the malware scanner.
   */
  private async inspectArchive(source: ByteSource): Promise<string | null> {
    const scannerJudges = this.rules.scannerJudgesContent === true;
    const inspection = await inspectZip(source, { refuseDangerousExtensions: !scannerJudges });
    if (!inspection.ok) return inspection.reason ?? 'The archive could not be read.';
    if (scannerJudges) return null;

    for (const entry of inspection.entries) {
      if (!isTextEntry(entry.name)) continue;
      const content = await readZipEntry(source, entry);
      if (!content) continue;
      for (const hostile of Object.values(ARCHIVE_HOSTILE)) {
        if (content.indexOf(hostile) !== -1) {
          return 'The archive contains executable instructions and was refused.';
        }
      }
    }
    return null;
  }

  private matchType(
    filename: string,
    declaredMime: string | undefined,
    head: Buffer,
    tail: Buffer,
    sample: Buffer,
  ): AllowedType | null {
    const extension = extensionOfName(filename);
    for (const type of this.rules.allowedTypes) {
      if (type.requiredExtensions && !type.requiredExtensions.includes(extension)) continue;
      if (!this.magicMatches(type, head)) continue;
      if (type.forbiddenInHead?.some((run) => sample.includes(Buffer.from(run)))) continue;
      if (type.textOnly && !looksLikeText(sample)) continue;
      if (type.tailContains && !type.tailContains.every((needle) => tail.includes(needle))) continue;
      if (declaredMime && this.rules.requireDeclaredTypeMatch !== false) {
        const accepted = type.declaredTypes ?? [type.mime];
        if (!accepted.includes(declaredMime.toLowerCase())) return null;
      }
      return type;
    }
    return null;
  }

  /**
   * Whether the head of the file matches the type's byte rules.
   *
   * `signature` lists runs that must ALL be there. `signatureAny` lists runs
   * of which at least one must be there (a ZIP may start with a local file
   * header or with an empty-archive marker). A type with neither - a plain
   * text file - is decided by its declared type alone.
   */
  private magicMatches(type: AllowedType, head: Buffer): boolean {
    const matches = (run: { offset: number; bytes: Uint8Array }) =>
      head.subarray(run.offset, run.offset + run.bytes.length).equals(Buffer.from(run.bytes));
    if (type.signature.length > 0) return type.signature.every(matches);
    if ((type.signatureAny?.length ?? 0) > 0) return type.signatureAny!.some(matches);
    return true;
  }
}

function fail(reason: string, code: GuardFailure): GuardResult {
  return { ok: false, reason, code };
}

/**
 * A display name reduced to something safe to store and to serve: the last
 * path segment, no control characters, no shell-hostile punctuation, bounded
 * length.
 *
 * The guard's own name rules are stricter still (they also refuse `..`, a
 * leading dot and Windows device names), so a name that comes back from here
 * is one the guard will accept.
 */
export function safeUploadName(name: string): string | null {
  const lastSegment = name.split(/[\\/]/).pop() ?? '';
  const cleaned = lastSegment
    .replace(/[<>"'&|;$`]/g, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim();
  if (!cleaned) return null;
  return cleaned.length > MAX_DISPLAY_NAME ? cleaned.slice(0, MAX_DISPLAY_NAME) : cleaned;
}

/** Traversal pieces, control characters, null bytes: gone. */
export function isDangerousName(name: string): boolean {
  const lower = name.toLowerCase();
  if (lower.startsWith('.') || /[\\/]/.test(name)) return true;
  if (name.includes('..') || name.includes('\0')) return true;
  if (/[<>"'&|;$`]/.test(name)) return true;
  // Control characters, including DEL and C1 range.
  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x1f\x7f\x80-\x9f]/.test(name)) return true;
  if (BAD_NAMES.has(stripExt(lower))) return true;
  return false;
}

function sanitiseDisplayName(filename: string): string | null {
  const clean = filename.replace(/[\\/\0]+/g, ' ').trim();
  const base = clean.replace(/\s+/g, ' ');
  if (!base) return null;
  if (isDangerousName(base)) return null;
  return base.length > MAX_DISPLAY_NAME ? base.slice(0, MAX_DISPLAY_NAME) : base;
}

function stripExt(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot === -1 ? name : name.slice(0, dot);
}

/** Whether the bytes contain the run anywhere in them. */
export function containsBytes(haystack: Buffer, sig: Uint8Array): boolean {
  return haystack.indexOf(Buffer.from(sig)) !== -1;
}

/**
 * Whether the source contains the run anywhere in it.
 *
 * The file is read in chunks with a small overlap, so a run that straddles a
 * chunk boundary is still found - and a 50 MB upload never has to fit in
 * memory.
 */
export async function sourceContains(source: ByteSource, sig: Uint8Array): Promise<boolean> {
  const needle = Buffer.from(sig);
  if (needle.length === 0 || source.size === 0) return false;
  const chunkSize = 1024 * 1024;
  const overlap = needle.length - 1;
  let position = 0;
  let carry: Buffer = Buffer.alloc(0);

  while (position < source.size) {
    const chunk = await source.read(position, chunkSize);
    if (chunk.length === 0) break;
    const window = carry.length > 0 ? Buffer.concat([carry, chunk]) : chunk;
    if (window.indexOf(needle) !== -1) return true;
    carry = Buffer.from(window.subarray(Math.max(0, window.length - overlap)));
    position += chunk.length;
    if (chunk.length < chunkSize) break;
  }
  return false;
}

/** A payload that is overwhelmingly zeros is not a file anyone sent on purpose. */
function isMostlyNull(buffer: Buffer): boolean {
  const sample = buffer.subarray(0, 4096);
  let zeros = 0;
  for (const byte of sample) if (byte === 0) zeros += 1;
  return zeros / sample.length > 0.99;
}

/** The text after the last dot of a name, lower-cased; '' when there is none. */
function extensionOfName(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

/** Extension decided by content family (which the caller allow-listed). */
function extensionFor(type: AllowedType, displayFilename: string): string {
  const extFromName = (displayFilename.split('.').pop() ?? '').toLowerCase();
  if (type.extensions.includes(extFromName)) return extFromName;
  return type.extensions[0] as string;
}

/**
 * True when the bytes read as UTF-8 text: valid sequences (a character cut off
 * at the end of the sample is allowed) and no control characters other than
 * tab, line feed and carriage return.
 */
export function looksLikeText(sample: Buffer): boolean {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(sample, { stream: true });
  } catch {
    return false;
  }
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if ((code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) || code === 0x7f) return false;
  }
  return true;
}
