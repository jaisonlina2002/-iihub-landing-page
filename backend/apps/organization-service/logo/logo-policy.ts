import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';

import { LOGO_MESSAGES, LOGO_UPLOAD } from './logo.constants';

/** The file as multer hands it over (memory storage). */
export interface IncomingLogoFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

export interface InspectedLogo {
  fileName: string;
  contentType: 'image/png' | 'image/jpeg';
  sizeBytes: number;
}

const ALLOWED: Record<string, 'image/png' | 'image/jpeg'> = {
  png: 'image/png',
  jpg: 'image/jpeg',
};

function magicMatches(bytes: Buffer, kind: string): boolean {
  if (kind === 'png') return bytes.length >= 8 && bytes.subarray(0, 8).equals(PNG_SIG);
  if (kind === 'jpg') return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  return false;
}

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function safeFileName(raw: string, contentType: 'image/png' | 'image/jpeg'): string {
  const fallback = `logo${contentType === 'image/png' ? '.png' : '.jpg'}`;
  const cleaned = raw
    .normalize('NFKD')
    .replace(/[^a-zA-Z0-9._-]/g, '')
    .replace(/^\.+/, '')
    .slice(0, 255);
  if (!cleaned) return fallback;
  return cleaned;
}

/**
 * The logo policy: a PNG or JPG whose magic bytes match what the browser
 * declared, at most 2 MB. SVG is refused on purpose - it can carry script -
 * and executables are refused because png/jpg are the whole list.
 */
export async function inspectLogo(
  file: IncomingLogoFile | undefined,
): Promise<InspectedLogo> {
  if (!file) throw new BadRequestException(LOGO_MESSAGES.MISSING_FILE);
  if (file.size === 0) throw new BadRequestException('That file is empty.');
  if (file.size > LOGO_UPLOAD.MAX_BYTES) {
    throw new PayloadTooLargeException(LOGO_MESSAGES.TOO_LARGE);
  }

  const extension = (file.originalname.split('.').pop() ?? '').toLowerCase();
  const byExtension = ALLOWED[extension];
  const declared = (file.mimetype ?? '').toLowerCase();
  const byDeclared = declared === 'image/png' ? 'image/png' : declared === 'image/jpeg' ? 'image/jpeg' : null;

  // The declared type and the extension must agree and both be allowed.
  if (!byExtension || !byDeclared) {
    throw new BadRequestException(LOGO_MESSAGES.UNSUPPORTED);
  }
  if (byExtension !== byDeclared) {
    throw new BadRequestException(LOGO_MESSAGES.CONTENT_MISMATCH);
  }
  if (!magicMatches(file.buffer.subarray(0, 8), extension)) {
    throw new BadRequestException(LOGO_MESSAGES.CONTENT_MISMATCH);
  }

  return {
    fileName: safeFileName(file.originalname, byDeclared),
    contentType: byDeclared,
    sizeBytes: file.size,
  };
}
