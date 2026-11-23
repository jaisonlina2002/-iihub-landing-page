import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { lstat, mkdir, open, readdir, rename, rm, stat, statfs } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import { createDecryptStream, createEncryptStream } from './envelope-crypto';
import type { KeyProvider } from './key-provider';
import {
  assertMediaPath,
  DOCUMENT_FOLDERS,
  IMAGE_FOLDERS,
  isEncryptedArea,
  isPublicArea,
  UUID_PATTERN,
} from './media-layout';

export class MediaObjectNotFoundError extends Error {
  constructor(relativePath: string) {
    super(`No media object at ${relativePath}`);
    this.name = 'MediaObjectNotFoundError';
  }
}

export class MediaStoreFullError extends Error {
  constructor(usedRatio: number) {
    super(`Media storage is ${Math.round(usedRatio * 100)}% full; new uploads are refused`);
    this.name = 'MediaStoreFullError';
  }
}

/**
 * Raw bytes at a layout path (media-layout.ts). One implementation per backend:
 * the staging disk now, a Cloud Storage bucket set later. Encryption is not
 * done here; MediaStore does it on top, the same for every backend.
 */
export interface RawMediaBackend {
  put(relativePath: string, source: Readable): Promise<void>;
  read(relativePath: string): Promise<Readable>;
  exists(relativePath: string): Promise<boolean>;
  remove(relativePath: string): Promise<void>;
  /** Removes every object under a prefix that is itself a layout directory. */
  removeDirectory(relativeDir: string): Promise<void>;
  /** Quarantine objects with their age, for the stale-upload sweep. */
  listQuarantine(): Promise<Array<{ id: string; modifiedAt: Date }>>;
  /** Share of the volume in use, 0..1; null when it cannot be measured (buckets). */
  usedRatio(): Promise<number | null>;
}

const isNotFound = (error: unknown) => (error as NodeJS.ErrnoException)?.code === 'ENOENT';

/**
 * The staging disk (/srv/media, Document 2 §3). Private areas are 0700 with
 * 0600 files; public areas are 2750 with 0640 files so the media host's group
 * (i2hub-web) can read them and nothing else. Modes are ignored on Windows.
 */
export class LocalMediaBackend implements RawMediaBackend {
  readonly rootDir: string;

  constructor(rootDir: string) {
    this.rootDir = path.resolve(rootDir);
  }

  async ensureLayout(): Promise<void> {
    await mkdir(this.rootDir, { recursive: true });
    const privateDirs = [
      'system/ingest/incoming',
      'system/ingest/quarantine',
      'system/evidence',
      'system/tmp',
      ...Object.values(DOCUMENT_FOLDERS).map((folder) => `documents/${folder}`),
      'documents/org-logo-files',
    ];
    for (const folder of Object.values(IMAGE_FOLDERS)) privateDirs.push(`images/${folder}/original`);
    for (const dir of privateDirs) {
      await mkdir(path.join(this.rootDir, dir), { recursive: true, mode: 0o700 });
    }
    const publicDirs = ['images/link-previews', ...Object.values(IMAGE_FOLDERS).map((folder) => `images/${folder}/display`)];
    for (const dir of publicDirs) {
      await mkdir(path.join(this.rootDir, dir), { recursive: true, mode: 0o2750 });
    }
  }

  /** The only way a layout path becomes a filesystem path. */
  private resolve(relativePath: string): string {
    assertMediaPath(relativePath);
    const full = path.resolve(this.rootDir, ...relativePath.split('/'));
    if (!full.startsWith(this.rootDir + path.sep)) throw new MediaObjectNotFoundError(relativePath);
    return full;
  }

  async put(relativePath: string, source: Readable): Promise<void> {
    const target = this.resolve(relativePath);
    const isPublic = isPublicArea(relativePath);
    // Created next to the target, then renamed: readers never see half a
    // file, and a public file is born in its setgid directory so it gets the
    // media host's group.
    await mkdir(path.dirname(target), { recursive: true, mode: isPublic ? 0o2750 : 0o700 });
    const partial = path.join(path.dirname(target), `.partial-${randomUUID()}`);
    try {
      await pipeline(source, createWriteStream(partial, { flags: 'wx', mode: isPublic ? 0o640 : 0o600 }));
      await rename(partial, target);
    } catch (error) {
      await rm(partial, { force: true });
      throw error;
    }
  }

  async read(relativePath: string): Promise<Readable> {
    const target = this.resolve(relativePath);
    try {
      // lstat: a planted symlink is not an object.
      if (!(await lstat(target)).isFile()) throw new MediaObjectNotFoundError(relativePath);
      const handle = await open(target, 'r');
      return handle.createReadStream();
    } catch (error) {
      if (error instanceof MediaObjectNotFoundError) throw error;
      if (isNotFound(error)) throw new MediaObjectNotFoundError(relativePath);
      throw error;
    }
  }

  async exists(relativePath: string): Promise<boolean> {
    try {
      return (await lstat(this.resolve(relativePath))).isFile();
    } catch (error) {
      if (isNotFound(error)) return false;
      throw error;
    }
  }

  async remove(relativePath: string): Promise<void> {
    await rm(this.resolve(relativePath), { force: true });
  }

  async removeDirectory(relativeDir: string): Promise<void> {
    // Only one image's display folder: images/<folder>/display/<ab>/<cd>/<uuid>/
    const match = /^images\/([a-z-]+)\/display\/([0-9a-f]{2})\/([0-9a-f]{2})\/([0-9a-f-]{36})\/$/.exec(relativeDir);
    if (
      !match ||
      !Object.values(IMAGE_FOLDERS).includes(match[1]) ||
      !UUID_PATTERN.test(match[4]) ||
      !match[4].startsWith(match[2] + match[3])
    ) {
      throw new MediaObjectNotFoundError(relativeDir);
    }
    await rm(path.join(this.rootDir, 'images', match[1], 'display', match[2], match[3], match[4]), {
      recursive: true,
      force: true,
    });
  }


  async listQuarantine(): Promise<Array<{ id: string; modifiedAt: Date }>> {
    const dir = path.join(this.rootDir, 'system', 'ingest', 'quarantine');
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch (error) {
      if (isNotFound(error)) return [];
      throw error;
    }
    const found: Array<{ id: string; modifiedAt: Date }> = [];
    for (const entry of entries) {
      if (!entry.isFile() || !UUID_PATTERN.test(entry.name)) continue;
      try {
        found.push({ id: entry.name, modifiedAt: (await stat(path.join(dir, entry.name))).mtime });
      } catch (error) {
        if (!isNotFound(error)) throw error;
      }
    }
    return found;
  }

  async usedRatio(): Promise<number | null> {
    try {
      const info = await statfs(this.rootDir);
      if (!info.blocks) return null;
      return 1 - info.bavail / info.blocks;
    } catch {
      return null;
    }
  }
}

export interface MediaStoreOptions {
  /** New uploads are refused at or above this share of the disk (Document 2 §3.5). */
  refuseUploadsAtRatio: number;
  /**
   * Encrypt private, quarantine and evidence files. On in production (forced,
   * see encryptionFrom). Off on staging: the key-management design (Cloud
   * KMS / AWS KMS) is a production feature, and staging holds test data only.
   */
  encrypt?: boolean;
}

/**
 * The media store every feature uses. Private, quarantine and evidence objects
 * are encrypted on the way in and decrypted on the way out (envelope-crypto);
 * public display sizes are stored as they are, because the media host serves
 * them directly.
 */
export class MediaStore {
  constructor(
    readonly backend: RawMediaBackend,
    private readonly keys: KeyProvider,
    private readonly options: MediaStoreOptions = { refuseUploadsAtRatio: 0.9, encrypt: true },
  ) {}

  get encrypting(): boolean {
    return this.options.encrypt !== false;
  }

  /** For new uploads only: refuses when the disk is nearly full. */
  async assertRoomForUpload(): Promise<void> {
    const ratio = await this.backend.usedRatio();
    if (ratio !== null && ratio >= this.options.refuseUploadsAtRatio) throw new MediaStoreFullError(ratio);
  }

  async put(relativePath: string, content: Buffer | Readable): Promise<void> {
    assertMediaPath(relativePath);
    const source = Buffer.isBuffer(content) ? Readable.from([content]) : content;
    if (!this.encrypting || !isEncryptedArea(relativePath)) return this.backend.put(relativePath, source);
    const encrypt = await createEncryptStream(this.keys);
    source.on('error', (error) => encrypt.destroy(error));
    await this.backend.put(relativePath, source.pipe(encrypt));
  }

  async read(relativePath: string): Promise<Readable> {
    const raw = await this.backend.read(relativePath);
    if (!this.encrypting || !isEncryptedArea(relativePath)) return raw;
    const decrypt = createDecryptStream(this.keys);
    raw.on('error', (error) => decrypt.destroy(error));
    return raw.pipe(decrypt);
  }

  async readBuffer(relativePath: string): Promise<Buffer> {
    const parts: Buffer[] = [];
    for await (const part of await this.read(relativePath)) parts.push(part as Buffer);
    return Buffer.concat(parts);
  }

  exists(relativePath: string): Promise<boolean> {
    return this.backend.exists(relativePath);
  }

  remove(relativePath: string): Promise<void> {
    return this.backend.remove(relativePath);
  }

  removeDirectory(relativeDir: string): Promise<void> {
    return this.backend.removeDirectory(relativeDir);
  }
}
