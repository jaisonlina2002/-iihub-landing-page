import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';

import {
  ATTACHMENT_TYPES,
  type AllowedType,
  type UploadRules,
  UploadGuard,
} from '../../media-service/media/upload-guard';

/** Chat files are capped at 20 MB, stricter than the 50 MB post-attachment rule. */
export const MESSAGE_ATTACHMENT = {
  FIELD: 'file',
  MAX_BYTES: 20 * 1024 * 1024,
  MAX_PER_MESSAGE: 5,
} as const;

const OLE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
const ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const bytes = (s: string) => Buffer.from(s, 'ascii');

const loose = (mimes: string[]) => [...mimes, 'application/octet-stream', ''];
const officeDeclared = loose([
  'application/msword',
  'application/vnd.ms-powerpoint',
  'application/vnd.ms-excel',
  'application/vnd.oasis.opendocument.text',
  'application/vnd.oasis.opendocument.presentation',
  'application/vnd.oasis.opendocument.spreadsheet',
]);

const EXTRA_TYPES: AllowedType[] = [
  {
    mime: 'application/msword',
    kind: 'doc',
    extensions: ['doc'],
    requiredExtensions: ['doc'],
    declaredTypes: loose(['application/msword']),
    signature: [{ offset: 0, bytes: OLE }],
  },
  {
    mime: 'application/vnd.ms-powerpoint',
    kind: 'ppt',
    extensions: ['ppt'],
    requiredExtensions: ['ppt'],
    declaredTypes: officeDeclared,
    signature: [{ offset: 0, bytes: OLE }],
  },
  {
    mime: 'application/vnd.ms-excel',
    kind: 'xls',
    extensions: ['xls'],
    requiredExtensions: ['xls'],
    declaredTypes: officeDeclared,
    signature: [{ offset: 0, bytes: OLE }],
  },
  {
    mime: 'text/rtf',
    kind: 'rtf',
    extensions: ['rtf'],
    requiredExtensions: ['rtf'],
    declaredTypes: loose(['text/rtf', 'application/rtf', 'text/plain']),
    signature: [{ offset: 0, bytes: bytes('{\\rtf') }],
    textOnly: true,
  },
  {
    mime: 'text/plain',
    kind: 'txt',
    extensions: ['txt'],
    requiredExtensions: ['txt'],
    declaredTypes: loose(['text/plain']),
    signature: [],
    textOnly: true,
  },
  {
    mime: 'application/vnd.oasis.opendocument.text',
    kind: 'odt',
    extensions: ['odt'],
    requiredExtensions: ['odt'],
    declaredTypes: officeDeclared,
    signature: [{ offset: 0, bytes: ZIP }],
    archive: true,
  },
  {
    mime: 'application/vnd.oasis.opendocument.presentation',
    kind: 'odp',
    extensions: ['odp'],
    requiredExtensions: ['odp'],
    declaredTypes: officeDeclared,
    signature: [{ offset: 0, bytes: ZIP }],
    archive: true,
  },
  {
    mime: 'application/vnd.oasis.opendocument.spreadsheet',
    kind: 'ods',
    extensions: ['ods'],
    requiredExtensions: ['ods'],
    declaredTypes: officeDeclared,
    signature: [{ offset: 0, bytes: ZIP }],
    archive: true,
  },
  {
    mime: 'image/gif',
    kind: 'gif',
    extensions: ['gif'],
    requiredExtensions: ['gif'],
    declaredTypes: loose(['image/gif']),
    signature: [],
    signatureAny: [
      { offset: 0, bytes: bytes('GIF87a') },
      { offset: 0, bytes: bytes('GIF89a') },
    ],
  },
];

const RULES: UploadRules = {
  maxBytes: MESSAGE_ATTACHMENT.MAX_BYTES,
  allowedTypes: [...ATTACHMENT_TYPES, ...EXTRA_TYPES],
  requireDeclaredTypeMatch: true,
  scannerJudgesContent: true,
};

export const MESSAGE_ATTACHMENT_ERRORS = {
  MISSING: 'Choose a file to upload.',
  EMPTY: 'That file is empty.',
  TOO_LARGE: 'Chat files can be up to 20 MB.',
  UNSUPPORTED: 'This file type is not supported in chat.',
  UNSAFE: "This file can't be uploaded. Try another one.",
  MISMATCH: 'The file does not match its type. Save it again and try again.',
} as const;

export interface IncomingChatFile {
  originalname: string;
  mimetype: string;
  size: number;
  path: string;
}

export async function inspectChatUpload(file: IncomingChatFile | undefined) {
  if (!file) throw new BadRequestException(MESSAGE_ATTACHMENT_ERRORS.MISSING);
  if (file.size === 0) throw new BadRequestException(MESSAGE_ATTACHMENT_ERRORS.EMPTY);
  if (file.size > MESSAGE_ATTACHMENT.MAX_BYTES) {
    throw new PayloadTooLargeException(MESSAGE_ATTACHMENT_ERRORS.TOO_LARGE);
  }
  const guard = new UploadGuard(RULES);
  const result = await guard.guard({
    filename: file.originalname,
    declaredMime: file.mimetype,
    path: file.path,
  });
  if (!result.ok) {
    switch (result.code) {
      case 'too-large':
        throw new PayloadTooLargeException(MESSAGE_ATTACHMENT_ERRORS.TOO_LARGE);
      case 'empty':
        throw new BadRequestException(MESSAGE_ATTACHMENT_ERRORS.EMPTY);
      case 'unsafe-name':
      case 'no-name':
        throw new BadRequestException(MESSAGE_ATTACHMENT_ERRORS.UNSUPPORTED);
      case 'hostile-payload':
      case 'unsafe-archive':
        throw new BadRequestException(MESSAGE_ATTACHMENT_ERRORS.UNSAFE);
      default:
        throw new BadRequestException(result.reason || MESSAGE_ATTACHMENT_ERRORS.MISMATCH);
    }
  }
  return result;
}
