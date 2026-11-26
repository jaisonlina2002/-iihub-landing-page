/**
 * The media folder layout. One top-level folder per kind of upload, so each
 * kind can be found, sized, backed up and cleaned on its own. The same
 * relative paths are used on the staging disk (/srv/media) and in production
 * buckets, so moving between them never rewrites a reference.
 *
 * The media root (MEDIA_ROOT, /srv/media/i2hub on staging) holds three folders:
 *
 *   images/<kind>/original/<ab>/<cd>/<id>.webp                   private master (max 4096 px)
 *   images/<kind>/display/<ab>/<cd>/<id>/<version>/<width>.webp  public display sizes
 *       <kind>: profile-photos, profile-covers, org-logos, org-covers,
 *               institution-logos, institution-covers, post-images
 *   images/link-previews/                                         link thumbnails
 *   documents/post-documents/<ab>/<cd>/<id>                       private only
 *   documents/resumes/<ab>/<cd>/<id>                              private only
 *   documents/org-logo-files/<ab>/<cd>/<id>                       private only
 *   system/ingest/...                                             uploads waiting for the scan (never served)
 *   system/evidence/<case_id>/<id>                                held for a legal request
 *   system/infected/images/<ab>/<cd>/<id>                         raw upload ClamAV found infected:
 *                                                                 kept 60 days as evidence, never served
 *   system/tmp/
 *
 * Only the display/ sub-folders (and link-previews/) are ever served by the
 * media host. Paths are built only from server-generated UUIDs and fixed
 * words; nothing a user typed ever reaches a path.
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

/** The top-level folder of each kind of image. */
export const IMAGE_FOLDERS: Record<ImagePurpose, string> = {
  avatar: 'profile-photos',
  cover: 'profile-covers',
  'org-logo': 'org-logos',
  'org-cover': 'org-covers',
  'inst-logo': 'institution-logos',
  'inst-cover': 'institution-covers',
  'post-image': 'post-images',
};

/** The top-level folder of each kind of document (private only). */
export const DOCUMENT_FOLDERS: Record<DocumentType, string> = {
  'post-document': 'post-documents',
  resume: 'resumes',
};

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

function imageFolder(purpose: ImagePurpose): string {
  const folder = IMAGE_FOLDERS[purpose];
  if (!folder) throw new InvalidMediaPathError('unknown purpose');
  return folder;
}

function checkVersionAndWidth(version: number, width: number): void {
  if (!Number.isInteger(version) || version < 1 || version > 1_000_000) {
    throw new InvalidMediaPathError('bad version');
  }
  if (!ALL_VARIANT_WIDTHS.includes(width)) throw new InvalidMediaPathError('bad width');
}

/** "3fa8…" -> "3f/a8": keeps any one directory small on a disk. */
export function shard(id: string): string {
  requireUuid(id, 'id');
  return `${id.slice(0, 2)}/${id.slice(2, 4)}`;
}

export function quarantinePath(id: string): string {
  return `system/ingest/quarantine/${requireUuid(id, 'id')}`;
}

/** The private cleaned master of an image. */
export function privateMasterPath(purpose: ImagePurpose, id: string): string {
  return `images/${imageFolder(purpose)}/original/${shard(id)}/${id}.webp`;
}

export function privateDocumentPath(type: DocumentType, id: string): string {
  const folder = DOCUMENT_FOLDERS[type];
  if (!folder) throw new InvalidMediaPathError('unknown document type');
  return `documents/${folder}/${shard(id)}/${id}`;
}

/** One public display size of an image. */
export function publicVariantPath(purpose: ImagePurpose, id: string, version: number, width: number): string {
  checkVersionAndWidth(version, width);
  return `images/${imageFolder(purpose)}/display/${shard(id)}/${id}/${version}/${width}.webp`;
}

/** The folder holding every display size and version of one image. */
export function publicVariantPrefix(purpose: ImagePurpose, id: string): string {
  return `images/${imageFolder(purpose)}/display/${shard(id)}/${id}/`;
}

/** The raw upload of an image ClamAV found infected (evidence, 60 days, private). */
export function infectedImagePath(id: string): string {
  return `system/infected/images/${shard(id)}/${id}`;
}

export function evidencePath(caseId: string, id: string): string {
  return `system/evidence/${requireUuid(caseId, 'case id')}/${requireUuid(id, 'id')}`;
}

const IMAGE_FOLDER_NAMES = Object.values(IMAGE_FOLDERS);
const DOCUMENT_FOLDER_NAMES = Object.values(DOCUMENT_FOLDERS);

/** Files that are encrypted by the app when encryption is on (production). */
export function isEncryptedArea(relativePath: string): boolean {
  if (relativePath.startsWith('system/')) return true;
  const [top, folder, sub] = relativePath.split('/');
  if (top === 'documents') return DOCUMENT_FOLDER_NAMES.includes(folder);
  return top === 'images' && IMAGE_FOLDER_NAMES.includes(folder) && sub === 'original';
}

/** Files the media host (Caddy, or the bucket backend) may serve. */
export function isPublicArea(relativePath: string): boolean {
  const [top, folder, sub] = relativePath.split('/');
  if (top !== 'images') return false;
  return (IMAGE_FOLDER_NAMES.includes(folder) && sub === 'display') || folder === 'link-previews';
}

const IMAGES = IMAGE_FOLDER_NAMES.join('|');
const DOCS = DOCUMENT_FOLDER_NAMES.join('|');
const WIDTHS = ALL_VARIANT_WIDTHS.join('|');
const SHARD = '[0-9a-f]{2}/[0-9a-f]{2}';

/**
 * The only shapes a stored path may take. Every store implementation checks a
 * path against this before touching the disk or a bucket, so "../", absolute
 * paths, odd characters or an unknown folder can never be reached.
 */
export const MEDIA_PATH_PATTERN = new RegExp(
  [
    `^system/ingest/quarantine/${UUID}$`,
    `^images/(${IMAGES})/original/${SHARD}/${UUID}\\.webp$`,
    `^images/(${IMAGES})/display/${SHARD}/${UUID}/[1-9][0-9]{0,6}/(${WIDTHS})\\.webp$`,
    `^documents/(${DOCS})/${SHARD}/${UUID}$`,
    `^system/evidence/${UUID}/${UUID}$`,
    `^system/infected/images/${SHARD}/${UUID}$`,
  ].join('|'),
);

export function assertMediaPath(relativePath: string): string {
  if (!MEDIA_PATH_PATTERN.test(relativePath)) throw new InvalidMediaPathError('not an allowed shape');
  return relativePath;
}

/**
 * Public URL of one display size. `baseUrl` is the media host
 * (MEDIA_PUBLIC_BASE_URL), e.g. https://media.staging.i2hub.in. The URL names
 * the folder but not the "display" sub-folder, which is all the host serves:
 *   https://media.staging.i2hub.in/profile-photos/3f/a8/<id>/1/480.webp
 */
export function publicVariantUrl(baseUrl: string, purpose: ImagePurpose, id: string, version: number, width: number): string {
  checkVersionAndWidth(version, width);
  return `${baseUrl.replace(/\/+$/, '')}/${imageFolder(purpose)}/${shard(id)}/${id}/${version}/${width}.webp`;
}

export interface PublicImageRef {
  purpose: ImagePurpose;
  id: string;
  version: number;
  width: number;
}

const PUBLIC_URL_PATH = new RegExp(`^(${IMAGES})/(${SHARD})/(${UUID})/([1-9][0-9]{0,6})/(${WIDTHS})\\.webp$`);

/**
 * Reads "<folder>/<ab>/<cd>/<id>/<version>/<width>.webp" (a public URL's path
 * after the base). Returns null for anything else, including a shard that does
 * not match the id.
 */
export function parsePublicImagePath(urlPath: string): PublicImageRef | null {
  const match = PUBLIC_URL_PATH.exec(urlPath);
  if (!match) return null;
  const [, folder, shardPart, id, version, width] = match;
  if (shardPart !== `${id.slice(0, 2)}/${id.slice(2, 4)}`) return null;
  const purpose = (Object.keys(IMAGE_FOLDERS) as ImagePurpose[]).find((p) => IMAGE_FOLDERS[p] === folder);
  if (!purpose) return null;
  return { purpose, id, version: Number(version), width: Number(width) };
}
