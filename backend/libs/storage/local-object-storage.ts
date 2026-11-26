import { randomUUID } from 'node:crypto';
import { constants as fsConstants, createWriteStream } from 'node:fs';
import { copyFile, lstat, mkdir, open, readdir, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import {
  InvalidStorageKeyError,
  type ObjectStorage,
  STORAGE_AREAS,
  STORAGE_KEY_PATTERN,
  type StorageArea,
  StorageObjectNotFoundError,
  type StoredObjectInfo,
} from './object-storage';
import { sha256OfStream } from './quarantine';

const isNotFound = (error: unknown) =>
  (error as NodeJS.ErrnoException)?.code === 'ENOENT';

/**
 * Development storage: one directory per area under a root that is never
 * served by the web server (main.ts registers no static assets). Objects are
 * only ever reached through the attachment service's authorization checks.
 */
export class LocalObjectStorage implements ObjectStorage {
  private readonly rootDir: string;
  private readonly areaDirs: Record<StorageArea, string>;
  private readonly sharded: ReadonlySet<StorageArea>;

  /**
   * `areaDirs` places an area somewhere other than "<root>/<area>". The
   * staging setup keeps quarantine and infected inside system/ingest/, an
   * owner-only folder that no web server mounts. Default: one folder per area
   * under the root.
   */
  /**
   * `sharded` areas keep each object in <area>/<ab>/<cd>/<key> (the first four
   * characters of the key), so no single folder grows to millions of files.
   */
  constructor(
    rootDir: string,
    areaDirs: Partial<Record<StorageArea, string>> = {},
    sharded: readonly StorageArea[] = [],
  ) {
    this.rootDir = path.resolve(rootDir);
    this.sharded = new Set(sharded);
    this.areaDirs = {
      quarantine: areaDirs.quarantine ?? 'quarantine',
      clean: areaDirs.clean ?? 'clean',
      infected: areaDirs.infected ?? 'infected',
    };
  }

  private dirOf(area: StorageArea): string {
    return path.join(this.rootDir, ...this.areaDirs[area].split('/'));
  }

  /** Owner-only directories (ignored on Windows, which has no POSIX modes). */
  async ensureLayout(): Promise<void> {
    for (const area of STORAGE_AREAS) {
      await mkdir(this.dirOf(area), { recursive: true, mode: 0o700 });
    }
  }

  /**
   * The only way a key becomes a path. The key must be a server-generated
   * UUID (no separators, no dots), and the result must sit directly inside the
   * area's directory - so "../" or an absolute path can never escape the root.
   */
  private pathFor(area: StorageArea, key: string): string {
    if (!STORAGE_AREAS.includes(area) || !STORAGE_KEY_PATTERN.test(key)) {
      throw new InvalidStorageKeyError();
    }
    const areaDir = this.sharded.has(area)
      ? path.join(this.dirOf(area), key.slice(0, 2), key.slice(2, 4))
      : this.dirOf(area);
    const fullPath = path.resolve(areaDir, key);
    if (path.dirname(fullPath) !== areaDir) throw new InvalidStorageKeyError();
    return fullPath;
  }

  async put(area: StorageArea, key: string, source: Readable): Promise<void> {
    const target = this.pathFor(area, key);
    // Written under a temporary name, then renamed: a reader never sees a
    // half-written object, and an interrupted write leaves no object behind.
    const partial = `${target}.partial-${randomUUID()}`;
    await mkdir(path.dirname(target), { recursive: true });
    try {
      await pipeline(source, createWriteStream(partial, { flags: 'wx', mode: 0o600 }));
      await rename(partial, target);
    } catch (error) {
      await rm(partial, { force: true });
      throw error;
    }
  }

  async move(key: string, from: StorageArea, to: StorageArea): Promise<void> {
    const source = this.pathFor(from, key);
    const target = this.pathFor(to, key);
    await mkdir(path.dirname(target), { recursive: true });
    try {
      await this.renameFile(source, target);
    } catch (error) {
      if (isNotFound(error)) throw new StorageObjectNotFoundError(from, key);
      // Areas on different filesystems cannot be renamed across (EXDEV). This
      // stopped every scanned attachment and logo on staging from reaching
      // the clean area while the waiting area was a RAM disk.
      if ((error as NodeJS.ErrnoException)?.code !== 'EXDEV') throw error;
      try {
        await this.copyAcross(source, target);
      } catch (copyError) {
        if (isNotFound(copyError)) throw new StorageObjectNotFoundError(from, key);
        throw copyError;
      }
      await rm(source, { force: true });
    }
  }

  /** The rename move() tries first; tests override it to act as two filesystems. */
  protected renameFile(source: string, target: string): Promise<void> {
    return rename(source, target);
  }

  /**
   * Crash-safe copy to another filesystem: write a .partial beside the
   * target, flush it, check its SHA-256 against the source, then rename it
   * into place and flush the folder. move() removes the source only after
   * this returns, so a crash at any point leaves at least one whole copy (a
   * stray .partial is never read as an object: keys are bare UUIDs).
   */
  private async copyAcross(source: string, target: string): Promise<void> {
    const partial = `${target}.partial-${randomUUID()}`;
    try {
      await copyFile(source, partial, fsConstants.COPYFILE_EXCL);
      const handle = await open(partial, 'r+');
      try {
        await handle.sync();
      } finally {
        await handle.close();
      }
      const [expected, actual] = await Promise.all([
        sha256OfStream((await open(source, 'r')).createReadStream()),
        sha256OfStream((await open(partial, 'r')).createReadStream()),
      ]);
      if (actual !== expected) throw new Error('storage.copy.checksum_mismatch');
      await rename(partial, target);
      const dir = await open(path.dirname(target), 'r');
      try {
        await dir.sync();
      } catch {
        // Some filesystems (and Windows) refuse fsync on a folder; the rename is still atomic.
      } finally {
        await dir.close();
      }
    } catch (error) {
      await rm(partial, { force: true });
      throw error;
    }
  }

  /**
   * lstat, not stat: a symlink planted under a valid key is not an object, so
   * it can never make another file on the disk look stored (or clean).
   */
  async exists(area: StorageArea, key: string): Promise<boolean> {
    try {
      return (await lstat(this.pathFor(area, key))).isFile();
    } catch (error) {
      if (isNotFound(error)) return false;
      throw error;
    }
  }

  async read(area: StorageArea, key: string): Promise<Readable> {
    const filePath = this.pathFor(area, key);
    try {
      // A symlink is refused like a missing object (see exists()).
      if (!(await lstat(filePath)).isFile()) throw new StorageObjectNotFoundError(area, key);
      // Opening first turns a missing object into an error here, instead of
      // an 'error' event after response headers have been sent.
      const handle = await open(filePath, 'r');
      return handle.createReadStream();
    } catch (error) {
      if (error instanceof StorageObjectNotFoundError) throw error;
      if (isNotFound(error)) throw new StorageObjectNotFoundError(area, key);
      throw error;
    }
  }

  async remove(area: StorageArea, key: string): Promise<void> {
    await rm(this.pathFor(area, key), { force: true });
  }

  async list(area: StorageArea): Promise<StoredObjectInfo[]> {
    if (!this.sharded.has(area)) return this.listDir(this.dirOf(area));
    // Two shard levels: <area>/<ab>/<cd>/<key>
    const found: StoredObjectInfo[] = [];
    for (const first of await this.subdirs(this.dirOf(area))) {
      for (const second of await this.subdirs(first)) found.push(...(await this.listDir(second)));
    }
    return found;
  }

  private async subdirs(dir: string): Promise<string[]> {
    try {
      return (await readdir(dir, { withFileTypes: true }))
        .filter((entry) => entry.isDirectory() && /^[0-9a-f]{2}$/.test(entry.name))
        .map((entry) => path.join(dir, entry.name));
    } catch (error) {
      if (isNotFound(error)) return [];
      throw error;
    }
  }

  private async listDir(areaDir: string): Promise<StoredObjectInfo[]> {
    let entries;
    try {
      entries = await readdir(areaDir, { withFileTypes: true });
    } catch (error) {
      if (isNotFound(error)) return [];
      throw error;
    }

    const objects: StoredObjectInfo[] = [];
    for (const entry of entries) {
      // Skips in-flight ".partial-" files and anything not created by put().
      if (!entry.isFile() || !STORAGE_KEY_PATTERN.test(entry.name)) continue;
      try {
        const info = await stat(path.join(areaDir, entry.name));
        objects.push({ key: entry.name, modifiedAt: info.mtime });
      } catch (error) {
        if (!isNotFound(error)) throw error; // removed meanwhile: skip
      }
    }
    return objects;
  }
}
