import { NotFoundException } from '@nestjs/common';

import { privateDocumentPath } from '../../../media-service/media-store/media-layout';
import type { MediaStore } from '../../../media-service/media-store/media-store';

/** Where a resume's file lives in the media store. */
export function resumePath(storageRef: string): string {
  return privateDocumentPath('resume', storageRef);
}

/**
 * The bytes of a stored resume: from the media store when the row names a
 * file, else from the old in-database copy (rows not yet moved by the
 * backfill). Used by the owner's download and by an organisation reading an
 * applicant's resume, so both read the same way.
 */
export async function readResumeContent(
  store: MediaStore | undefined,
  row: { storageRef: string | null; content: Uint8Array | null },
): Promise<Uint8Array> {
  if (row.storageRef && store) return new Uint8Array(await store.readBuffer(resumePath(row.storageRef)));
  if (row.content) return row.content;
  throw new NotFoundException('The resume file is no longer available.');
}
