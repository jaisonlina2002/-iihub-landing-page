import * as crypto from 'node:crypto';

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
 *                   type are refused outright — script/PHP code inside an
 *                   image, PE/MZ executables posing as media, and PDFs with
 *                   JavaScript, embedded launches or acroform macro action
 *                   tags that drive PDF-reader exploits;
 *  - empty:         zero-byte or all-null payloads are refused.
 *
 * This module has no dependency on a framework: the PST-03 controller (and
 * anybody else — profile resume etc.) calls it directly, so flooring the
 * same rules everywhere needs no wiring work.
 */

export interface UploadRules {
  /** Hard byte ceiling, measured from the received buffer. */
  maxBytes: number;
  /** The only content types allowed, each with its magic-byte probe. */
  allowedTypes: readonly AllowedType[];
}

export interface AllowedType {
  /** The MIME type the API will serve the file as. */
  mime: string;
  /** Extensions this content type may take, checked case-insensitively. */
  extensions: readonly string[];
  /** Each of these byte runs must appear at its exact offset. */
  signature: readonly { readonly offset: number; readonly bytes: Uint8Array }[];
  /** Signatures that appearing ANYWHERE in the file are an instant refusal. */
  hostileSignatures?: readonly Uint8Array[];
}

export interface GuardInput {
  filename: string;
  declaredMime: string | undefined;
  /** The exact upload; never trust len for it. */
  buffer: Buffer;
}

export type GuardResult =
  | { ok: true; storedName: string; mime: string; displayFilename: string }
  | { ok: false; reason: string };

const asc = (text: string) => text.split('').map((c) => c.charCodeAt(0));

/** Shared hostile markers, refused inside every uploaded file. */
const HOSTILE = {
  php: Buffer.from(asc('<?php')),
  scriptTag: Buffer.from(asc('<script')),
  peExecutable: Buffer.from([0x4d, 0x5a]),
} as const;

/** The baseline allow-list: content that staging actually needs today.
 *  Extend by adding types to a caller's rule set, never by removing checks. */
export const BASE_TYPES: AllowedType[] = [
  {
    mime: 'image/png',
    extensions: ['png'],
    signature: [{ offset: 0, bytes: Buffer.from(asc('\x89PNG\r\n\x1a\n')) }],
    hostileSignatures: [HOSTILE.php, HOSTILE.scriptTag, HOSTILE.peExecutable],
  },
  {
    mime: 'image/jpeg',
    extensions: ['jpg', 'jpeg'],
    signature: [{ offset: 0, bytes: Buffer.from([0xff, 0xd8, 0xff]) }],
    hostileSignatures: [HOSTILE.php, HOSTILE.scriptTag, HOSTILE.peExecutable, Buffer.from(asc('%PDF-'))],
  },
  {
    mime: 'image/webp',
    extensions: ['webp'],
    signature: [
      { offset: 0, bytes: Buffer.from(asc('RIFF')) },
      { offset: 8, bytes: Buffer.from(asc('WEBP')) },
    ],
    hostileSignatures: [HOSTILE.php, HOSTILE.scriptTag, HOSTILE.peExecutable],
  },
  {
    // PDF reader exploits ride /JavaScript, /JS, /Launch, /OpenAction and
    // /AcroForm action entries; all are refused outright, whichever reader
    // a reporter opens the file with later.
    mime: 'application/pdf',
    extensions: ['pdf'],
    signature: [{ offset: 0, bytes: Buffer.from(asc('%PDF-')) }],
    hostileSignatures: [
      HOSTILE.php, HOSTILE.scriptTag, HOSTILE.peExecutable,
      Buffer.from(asc('/JavaScript')), Buffer.from(asc('/JS')),
      Buffer.from(asc('/Launch')), Buffer.from(asc('/OpenAction')),
      Buffer.from(asc('/AcroForm')),
    ],
  },
];

export const BASE_RULES: UploadRules = {
  maxBytes: 5 * 1024 * 1024,
  allowedTypes: BASE_TYPES,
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
  guard(input: GuardInput): GuardResult {
    const { buffer, declaredMime, filename } = input;

    if (buffer.length === 0) return fail('The uploaded file is empty.');
    if (buffer.length > this.rules.maxBytes) {
      return fail(
        `The uploaded file is ${buffer.length} bytes, over the ${this.rules.maxBytes}-byte allowance.`,
      );
    }
    if (isMostlyNull(buffer)) return fail('The uploaded file carries no readable content.');

    // Inspect the RAW client name first: a traversal or null byte in it is a
    // refusal, never something to wash clean and continue with.
    if (isDangerousName(filename)) {
      return fail('The uploaded file has an unsafe file name.');
    }
    const display = sanitiseDisplayName(filename);
    if (!display) return fail('The uploaded file has no usable file name.');

    const type = this.matchType(declaredMime, buffer);
    if (!type) {
      return fail(
        'The uploaded file type is not supported or the file content does not match what it claims to be.',
      );
    }

    for (const hostile of type.hostileSignatures ?? []) {
      if (containsBytes(buffer, hostile)) {
        return fail('The uploaded file contains executable instructions and was refused.');
      }
    }

    return {
      ok: true,
      storedName: `${Date.now().toString(36)}.${extensionFor(type, display)}.${crypto.randomBytes(12).toString('hex')}`,
      mime: type.mime,
      displayFilename: display,
    };
  }

  private matchType(declaredMime: string | undefined, buffer: Buffer): AllowedType | null {
    for (const type of this.rules.allowedTypes) {
      const magicOk = type.signature.every(({ offset, bytes }) =>
        buffer
          .subarray(offset, offset + bytes.length)
          .equals(Buffer.from(bytes)),
      );
      if (!magicOk) continue;
      if (declaredMime && declaredMime.toLowerCase() !== type.mime) return null;
      return type;
    }
    return null;
  }
}

function fail(reason: string): GuardResult {
  return { ok: false, reason };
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

function containsBytes(haystack: Buffer, sig: Uint8Array): boolean {
  return haystack.indexOf(Buffer.from(sig)) !== -1;
}

/** A payload that is overwhelmingly zeros is not a file anyone sent on purpose. */
function isMostlyNull(buffer: Buffer): boolean {
  const sample = buffer.subarray(0, 4096);
  let zeros = 0;
  for (const byte of sample) if (byte === 0) zeros += 1;
  return zeros / sample.length > 0.99;
}

/** Extension decided by content family (which the caller allow-listed). */
function extensionFor(type: AllowedType, displayFilename: string): string {
  const extFromName = (displayFilename.split('.').pop() ?? '').toLowerCase();
  if (type.extensions.includes(extFromName)) return extFromName;
  return type.extensions[0] as string;
}
