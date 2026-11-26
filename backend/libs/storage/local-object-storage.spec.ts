import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { text } from 'node:stream/consumers';

import { LocalObjectStorage } from './local-object-storage';
import {
  InvalidStorageKeyError,
  type StorageArea,
  StorageObjectNotFoundError,
} from './object-storage';

/**
 * Windows only lets ordinary users create symlinks in Developer Mode. Probe
 * once, so the symlink test is reported as skipped there instead of passing
 * without checking anything. It always runs on the Linux CI runner.
 */
const canSymlink = (() => {
  const dir = mkdtempSync(path.join(tmpdir(), 'iihub-symlink-probe-'));
  try {
    writeFileSync(path.join(dir, 'target'), 'x');
    symlinkSync(path.join(dir, 'target'), path.join(dir, 'link'));
    return true;
  } catch {
    return false;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
})();

describe('LocalObjectStorage', () => {
  let root: string;
  let storage: LocalObjectStorage;

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'iihub-storage-'));
    storage = new LocalObjectStorage(root);
    await storage.ensureLayout();
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  const body = (content: string) => Readable.from([Buffer.from(content)]);

  it('creates one directory per area', async () => {
    expect((await readdir(root)).sort()).toEqual(['clean', 'infected', 'quarantine']);
  });

  it('stores, reads, moves and removes an object', async () => {
    const key = randomUUID();
    await storage.put('quarantine', key, body('hello'));

    expect(await storage.exists('quarantine', key)).toBe(true);
    expect(await text(await storage.read('quarantine', key))).toBe('hello');

    await storage.move(key, 'quarantine', 'clean');
    expect(await storage.exists('quarantine', key)).toBe(false);
    expect(await text(await storage.read('clean', key))).toBe('hello');

    await storage.remove('clean', key);
    expect(await storage.exists('clean', key)).toBe(false);
  });

  /** As if each area were on its own filesystem: every rename between areas fails with EXDEV. */
  class TwoFilesystems extends LocalObjectStorage {
    protected override renameFile(): Promise<void> {
      return Promise.reject(Object.assign(new Error('EXDEV: cross-device link not permitted'), { code: 'EXDEV' }));
    }
  }

  it('moves between filesystems by copying, then removing the source', async () => {
    const across = new TwoFilesystems(root);
    const key = randomUUID();
    await across.put('quarantine', key, body('scanned clean'));

    await across.move(key, 'quarantine', 'clean');

    expect(await across.exists('quarantine', key)).toBe(false);
    expect(await text(await across.read('clean', key))).toBe('scanned clean');
    // No temporary copy is left beside it.
    expect(await readdir(path.join(root, 'clean'))).toEqual([key]);
  });

  it('reports a missing object as not found when moving between filesystems too', async () => {
    const across = new TwoFilesystems(root);
    await expect(across.move(randomUUID(), 'quarantine', 'clean')).rejects.toBeInstanceOf(
      StorageObjectNotFoundError,
    );
    expect(await readdir(path.join(root, 'clean'))).toEqual([]);
  });

  it('removing an object that is not there is fine', async () => {
    await expect(storage.remove('clean', randomUUID())).resolves.toBeUndefined();
  });

  it('reports a missing object as StorageObjectNotFoundError', async () => {
    await expect(storage.read('clean', randomUUID())).rejects.toBeInstanceOf(
      StorageObjectNotFoundError,
    );
    await expect(storage.move(randomUUID(), 'quarantine', 'clean')).rejects.toBeInstanceOf(
      StorageObjectNotFoundError,
    );
  });

  it('leaves nothing behind when a write fails part-way', async () => {
    const key = randomUUID();
    const failing = new Readable({
      read() {
        this.push(Buffer.from('partial'));
        this.destroy(new Error('connection reset'));
      },
    });

    await expect(storage.put('quarantine', key, failing)).rejects.toThrow('connection reset');

    expect(await storage.exists('quarantine', key)).toBe(false);
    expect(await readdir(path.join(root, 'quarantine'))).toEqual([]);
  });

  describe('path safety', () => {
    it.each([
      ['a parent-directory key', '../escape'],
      ['a nested path', `${randomUUID()}/x`],
      ['a Windows path', `..\\..\\evil`],
      ['an absolute path', path.join(tmpdir(), 'evil')],
      ['a key with an extension', `${randomUUID()}.pdf`],
      ['an empty key', ''],
      ['a user file name', 'report.pdf'],
    ])('refuses %s', async (_label, key) => {
      await expect(storage.put('quarantine', key, body('x'))).rejects.toBeInstanceOf(
        InvalidStorageKeyError,
      );
      await expect(storage.read('quarantine', key)).rejects.toBeInstanceOf(InvalidStorageKeyError);
      await expect(storage.remove('quarantine', key)).rejects.toBeInstanceOf(
        InvalidStorageKeyError,
      );
      await expect(storage.exists('quarantine', key)).rejects.toBeInstanceOf(
        InvalidStorageKeyError,
      );
    });

    it('refuses an unknown area', async () => {
      await expect(
        storage.put('../public' as StorageArea, randomUUID(), body('x')),
      ).rejects.toBeInstanceOf(InvalidStorageKeyError);
    });

    (canSymlink ? it : it.skip)(
      'never treats a planted symlink as a stored (or clean) object',
      async () => {
        const secret = path.join(root, '..', `outside-${randomUUID()}.txt`);
        await writeFile(secret, 'not for download');
        const key = randomUUID();
        await symlink(secret, path.join(root, 'clean', key));

        try {
          expect(await storage.exists('clean', key)).toBe(false);
          await expect(storage.read('clean', key)).rejects.toBeInstanceOf(
            StorageObjectNotFoundError,
          );
        } finally {
          await rm(secret, { force: true });
        }
      },
    );

    it('writes nothing outside the root', async () => {
      await expect(storage.put('quarantine', '../../escape', body('x'))).rejects.toThrow();
      expect((await readdir(root)).sort()).toEqual(['clean', 'infected', 'quarantine']);
    });
  });

  describe('list', () => {
    it('lists stored objects only - no partial or foreign files', async () => {
      const key = randomUUID();
      await storage.put('clean', key, body('x'));
      await writeFile(path.join(root, 'clean', `${randomUUID()}.partial-abc`), 'x');
      await writeFile(path.join(root, 'clean', 'notes.txt'), 'x');

      const listed = await storage.list('clean');

      expect(listed.map((o) => o.key)).toEqual([key]);
      // Not toBeInstanceOf(Date): fs returns Node's Date, a different realm
      // from the test's under Jest's ESM mode.
      expect(Number.isNaN(listed[0].modifiedAt.getTime())).toBe(false);
    });

    it('returns nothing for an area whose directory is gone', async () => {
      await rm(path.join(root, 'infected'), { recursive: true });
      await expect(storage.list('infected')).resolves.toEqual([]);
    });
  });

  describe('sharded areas (documents/<ab>/<cd>/<key>)', () => {
    it('stores, reads, lists and removes objects in two shard levels', async () => {
      const shardRoot = await mkdtemp(path.join(tmpdir(), 'iihub-shard-'));
      try {
        const sharded = new LocalObjectStorage(shardRoot, { clean: 'documents/post-documents' }, ['clean']);
        await sharded.ensureLayout();
        const key = randomUUID();
        await sharded.put('clean', key, Readable.from([Buffer.from('doc')]));
        const onDisk = path.join(shardRoot, 'documents', 'post-documents', key.slice(0, 2), key.slice(2, 4), key);
        expect(await readFile(onDisk, 'utf8')).toBe('doc');
        expect((await sharded.list('clean')).map((o) => o.key)).toEqual([key]);
        await sharded.remove('clean', key);
        expect(await sharded.exists('clean', key)).toBe(false);
      } finally {
        await rm(shardRoot, { recursive: true, force: true });
      }
    });
  });
});
