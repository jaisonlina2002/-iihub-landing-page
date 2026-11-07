import { BadRequestException } from '@nestjs/common';

/**
 * Keyset cursor for lists ordered by (timestamp DESC, id DESC): the last row's
 * timestamp and id, base64url encoded. The next page is "older than this".
 */
export function encodeCursor(at: Date, id: string): string {
  return Buffer.from(`${at.toISOString()}|${id}`).toString('base64url');
}

export function decodeCursor(cursor: string): { at: Date; id: string } {
  const [iso, id] = Buffer.from(cursor, 'base64url').toString().split('|');
  const at = new Date(iso ?? '');
  if (!id || Number.isNaN(at.getTime()) || !/^[0-9a-f-]{36}$/i.test(id)) {
    throw new BadRequestException('Invalid cursor');
  }
  return { at, id };
}
