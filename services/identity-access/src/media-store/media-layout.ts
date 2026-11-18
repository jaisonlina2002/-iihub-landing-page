/**
 * The media object layout (docs/architecture/media/02-storage-infrastructure-cost.md §2).
 * The same relative paths are used on the staging disk (/srv/media) and in
 * production buckets, so moving between them never rewrites a reference.
 *
 *   ingest/quarantine/<id>                              raw upload, encrypted, waits for scan + processing
 *   private/masters/<purpose>/<ab>/<cd>/<id>.webp       cleaned full-size image, encrypted
 *   private/documents/<type>/<ab>/<cd>/<id>             documents and resumes, encrypted
 *   public/v/<ab>/<cd>/<id>/<version>/<size>.webp       display sizes, served by the media host
 *   evidence/<case_id>/<id>                             held for a legal request, encrypted
 *
 * Paths are built only from server-generated UUIDs and fixed words. Nothing a
 * user typed (a name, a file name) ever reaches a path.
 */

export const IMAGE_PURPOSES = [
  'avatar',
  'cover',
  'org-logo',
  'org-cover',
  'inst-logo',
  'inst-cover',
  'post-image',
] as const;
export type ImagePurpose = (typeof IMAGE_PURPOSES)[number];

export const DOCUMENT_TYPES = ['post-document', 'resume'] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

/**
 * Display widths produced for each purpose. Small square images (avatars,
 * logos) need only small sizes; covers and post images need wide ones.
 * An image is never enlarged: a size wider than the source is skipped.
 */
export const VARIANT_WIDTHS: Record<ImagePurpose, readonly number[]> = {
  avatar: [160, 480],
  'org-logo': [160, 480],
  'inst-logo': [160, 480],
  cover: [960, 1600],
  'org-cover': [960, 1600],
  'inst-cover': [960, 1600],
  'post-image': [480, 960, 1600],
};

/** Every width any purpose may produce; the public path refuses anything else. */
export const ALL_VARIANT_WIDTHS: readonly number[] = [160, 480, 960, 1600];

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
export const UUID_PATTERN = new RegExp(`^${UUID}$`);

export class InvalidMediaPathError extends Error {
  constructor(detail: string) {
    super(`Invalid media path: ${detail}`);
    this.name = 'InvalidMediaPathError';
  }
}

function requireUuid(id: string, what: string): string {
  if (!UUID_PATTERN.test(id)) throw new InvalidMediaPathError(`${what} is not a UUID`);
  return id;
}

/** "3fa8…" -> "3f/a8": keeps any one directory small on a disk. */
export function shard(id: string): string {
  requireUuid(id, 'id');
  return `${id.slice(0, 2)}/${id.slice(2, 4)}`;
}

export function quarantinePath(id: string): string {
  return `ingest/quarantine/${requireUuid(id, 'id')}`;
}

export function privateMasterPath(purpose: ImagePurpose, id: string): string {
  if (!IMAGE_PURPOSES.includes(purpose)) throw new InvalidMediaPathError('unknown purpose');
  return `private/masters/${purpose}/${shard(id)}/${id}.webp`;
}

export function privateDocumentPath(type: DocumentType, id: string): string {
  if (!DOCUMENT_TYPES.includes(type)) throw new InvalidMediaPathError('unknown document type');
  return `private/documents/${type}/${shard(id)}/${id}`;
}

export function publicVariantPath(id: string, version: number, width: number): string {
  if (!Number.isInteger(version) || version < 1 || version > 1_000_000) {
    throw new InvalidMediaPathError('bad version');
  }
  if (!ALL_VARIANT_WIDTHS.includes(width)) throw new InvalidMediaPathError('bad width');
  return `public/v/${shard(id)}/${id}/${version}/${width}.webp`;
}

export function publicVariantPrefix(id: string): string {
  return `public/v/${shard(id)}/${id}/`;
}

export function evidencePath(caseId: string, id: string): string {
  return `evidence/${requireUuid(caseId, 'case id')}/${requireUuid(id, 'id')}`;
}

/** Areas whose files are encrypted by the app before they are stored. */
export function isEncryptedArea(relativePath: string): boolean {
  return (
    relativePath.startsWith('ingest/') ||
    relativePath.startsWith('private/') ||
    relativePath.startsWith('evidence/')
  );
}

/** Areas the media host (Caddy, or the bucket backend) may read. */
export function isPublicArea(relativePath: string): boolean {
  return relativePath.startsWith('public/') || relativePath.startsWith('link-previews/');
}

const PURPOSES = IMAGE_PURPOSES.join('|');
const DOC_TYPES = DOCUMENT_TYPES.join('|');
const WIDTHS = ALL_VARIANT_WIDTHS.join('|');
const SHARD = '[0-9a-f]{2}/[0-9a-f]{2}';

/**
 * The only shapes a stored path may take. Every store implementation checks a
 * path against this before touching the disk or a bucket, so "../", absolute
 * paths, odd characters or an unknown area can never be reached.
 */
export const MEDIA_PATH_PATTERN = new RegExp(
  [
    `^ingest/quarantine/${UUID}$`,
    `^private/masters/(${PURPOSES})/${SHARD}/${UUID}\\.webp$`,
    `^private/documents/(${DOC_TYPES})/${SHARD}/${UUID}$`,
    `^public/v/${SHARD}/${UUID}/[1-9][0-9]{0,6}/(${WIDTHS})\\.webp$`,
    `^evidence/${UUID}/${UUID}$`,
  ].join('|'),
);

export function assertMediaPath(relativePath: string): string {
  if (!MEDIA_PATH_PATTERN.test(relativePath)) throw new InvalidMediaPathError('not an allowed shape');
  return relativePath;
}

/**
 * Public URL of one display size. `baseUrl` is the media host
 * (MEDIA_PUBLIC_BASE_URL), e.g. https://media.staging.i2hub.in. The leading
 * "public/" is the area on disk and is not part of the URL: the media host
 * serves the public area at its root.
 */
export function publicVariantUrl(baseUrl: string, id: string, version: number, width: number): string {
  const relative = publicVariantPath(id, version, width).slice('public/'.length);
  return `${baseUrl.replace(/\/+$/, '')}/${relative}`;
}
