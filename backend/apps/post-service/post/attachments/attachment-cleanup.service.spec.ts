import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';

import { jest } from '@jest/globals';

import type { ConfigService } from '@nestjs/config';

import type { PrismaService } from '../../../../libs/database/postgres/prisma.service';
import { LocalObjectStorage } from '../../../../libs/storage/local-object-storage';
import type { StorageArea } from '../../../../libs/storage/object-storage';
import {
  AttachmentCleanupService,
  INCOMING_MAX_AGE_MS,
  ORPHAN_GUARD_MIN_CANDIDATES,
  ORPHAN_MAX_AGE_MS,
} from './attachment-cleanup.service';

describe('AttachmentCleanupService - abandoned uploads', () => {
  let root: string;
  let incomingDir: string;
  let storage: LocalObjectStorage;
  let service: AttachmentCleanupService;
  const referenced = new Set<string>();
  const findFirst = jest.fn(async (args: { where: { storageRef: string } }) =>
    referenced.has(args.where.storageRef) ? { id: 'row' } : null,
  );
  // The migration check: [] = no lock, no unfinished migration.
  let advisoryLockHeld = false;
  let unfinishedMigration = false;
  let migrationCheckFails = false;
  const queryRaw = jest.fn(async (strings: TemplateStringsArray) => {
    if (migrationCheckFails) throw new Error('relation "_prisma_migrations" does not exist');
    const sql = strings.join('?');
    if (sql.includes('pg_locks')) return advisoryLockHeld ? [{ '?column?': 1 }] : [];
    if (sql.includes('_prisma_migrations')) return unfinishedMigration ? [{ '?column?': 1 }] : [];
    throw new Error(`unexpected query: ${sql}`);
  });
  const prisma = () => ({ postAttachment: { findFirst }, $queryRaw: queryRaw }) as unknown as PrismaService;

  const now = Date.now();
  const ago = (ms: number) => new Date(now - ms);

  const aged = async (filePath: string, at: Date) => utimes(filePath, at, at);

  const storeObject = async (area: StorageArea, age: number): Promise<string> => {
    const key = randomUUID();
    await storage.put(area, key, Readable.from([Buffer.from('x')]));
    await aged(path.join(root, area, key), ago(age));
    return key;
  };

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'iihub-cleanup-'));
    incomingDir = path.join(root, 'incoming');
    await mkdir(incomingDir);
    storage = new LocalObjectStorage(root);
    await storage.ensureLayout();
    referenced.clear();
    findFirst.mockClear();
    queryRaw.mockClear();
    advisoryLockHeld = false;
    unfinishedMigration = false;
    migrationCheckFails = false;
    service = new AttachmentCleanupService(prisma(), storage, { rootDir: root, incomingDir });
  });

  afterEach(async () => {
    service.onModuleDestroy();
    await rm(root, { recursive: true, force: true });
  });

  it('removes temporary uploads older than an hour and keeps recent ones', async () => {
    const stale = path.join(incomingDir, randomUUID());
    const fresh = path.join(incomingDir, randomUUID());
    await writeFile(stale, 'interrupted upload');
    await writeFile(fresh, 'in progress');
    await aged(stale, ago(INCOMING_MAX_AGE_MS + 60_000));

    const result = await service.sweep(now);

    expect(result.incomingRemoved).toBe(1);
    expect(await readdir(incomingDir)).toEqual([path.basename(fresh)]);
  });

  it('removes an old object that no attachment references', async () => {
    const orphan = await storeObject('quarantine', ORPHAN_MAX_AGE_MS + 60_000);

    const result = await service.sweep(now);

    expect(result.orphansRemoved).toBe(1);
    expect(await storage.exists('quarantine', orphan)).toBe(false);
  });

  it('never removes an object that an attachment references, however old', async () => {
    const kept = await storeObject('clean', ORPHAN_MAX_AGE_MS * 10);
    referenced.add(kept);

    await service.sweep(now);

    expect(await storage.exists('clean', kept)).toBe(true);
    expect(findFirst).toHaveBeenCalledWith({ where: { storageRef: kept }, select: { id: true } });
  });

  it('leaves a recent unreferenced object alone (its upload may still be finishing)', async () => {
    const recent = await storeObject('quarantine', 60_000);

    await service.sweep(now);

    expect(await storage.exists('quarantine', recent)).toBe(true);
  });

  it('keeps an infected object while its row exists, removes it once no row references it', async () => {
    const kept = await storeObject('infected', ORPHAN_MAX_AGE_MS * 10);
    referenced.add(kept);
    const orphan = await storeObject('infected', ORPHAN_MAX_AGE_MS * 10);

    await service.sweep(now);

    expect(await storage.exists('infected', kept)).toBe(true);
    // Its row was purged after 30 days, or the person deleted their account.
    expect(await storage.exists('infected', orphan)).toBe(false);
  });

  it('copes with no incoming directory yet', async () => {
    await rm(incomingDir, { recursive: true });
    await expect(service.sweep(now)).resolves.toEqual({ incomingRemoved: 0, orphansRemoved: 0 });
  });

  describe('migration-safe orphan pass', () => {
    it('deletes nothing while a Prisma migration holds its advisory lock', async () => {
      const orphan = await storeObject('quarantine', ORPHAN_MAX_AGE_MS + 60_000);
      advisoryLockHeld = true;

      const result = await service.sweep(now);

      expect(result).toMatchObject({ orphansRemoved: 0, orphanPassSkipped: 'migration-in-flight' });
      expect(await storage.exists('quarantine', orphan)).toBe(true);
      expect(findFirst).not.toHaveBeenCalled();
    });

    it('deletes nothing while _prisma_migrations has a started-but-unfinished row', async () => {
      const orphan = await storeObject('clean', ORPHAN_MAX_AGE_MS + 60_000);
      unfinishedMigration = true;

      const result = await service.sweep(now);

      expect(result.orphanPassSkipped).toBe('migration-in-flight');
      expect(await storage.exists('clean', orphan)).toBe(true);
    });

    it('fails closed when the migration check itself errors', async () => {
      const orphan = await storeObject('quarantine', ORPHAN_MAX_AGE_MS + 60_000);
      migrationCheckFails = true;

      const result = await service.sweep(now);

      expect(result.orphanPassSkipped).toBe('migration-check-failed');
      expect(await storage.exists('quarantine', orphan)).toBe(true);
    });

    it('re-checks just before deleting: a migration that starts mid-sweep stops it', async () => {
      const orphan = await storeObject('quarantine', ORPHAN_MAX_AGE_MS + 60_000);
      // The lock appears after the candidates are listed (first findFirst).
      findFirst.mockImplementationOnce(async () => {
        advisoryLockHeld = true;
        return null;
      });

      const result = await service.sweep(now);

      expect(result.orphanPassSkipped).toBe('migration-in-flight');
      expect(await storage.exists('quarantine', orphan)).toBe(true);
    });

    it('refuses a mass deletion when most stored objects have no record (wrong or reset database)', async () => {
      const keys: string[] = [];
      for (let i = 0; i < ORPHAN_GUARD_MIN_CANDIDATES + 1; i++) {
        keys.push(await storeObject('clean', ORPHAN_MAX_AGE_MS + 60_000));
      }

      const result = await service.sweep(now);

      expect(result).toMatchObject({ orphansRemoved: 0, orphanPassSkipped: 'mass-deletion-guard' });
      for (const key of keys) expect(await storage.exists('clean', key)).toBe(true);
    });

    it('still removes a few real orphans among many referenced files', async () => {
      const kept: string[] = [];
      for (let i = 0; i < ORPHAN_GUARD_MIN_CANDIDATES + 5; i++) {
        const key = await storeObject('clean', ORPHAN_MAX_AGE_MS + 60_000);
        referenced.add(key);
        kept.push(key);
      }
      const orphan = await storeObject('clean', ORPHAN_MAX_AGE_MS + 60_000);

      const result = await service.sweep(now);

      expect(result.orphansRemoved).toBe(1);
      expect(result.orphanPassSkipped).toBeUndefined();
      expect(await storage.exists('clean', orphan)).toBe(false);
      for (const key of kept) expect(await storage.exists('clean', key)).toBe(true);
    });

    it('can be switched off with ATTACHMENT_ORPHAN_SWEEP=off; temp uploads are still cleaned', async () => {
      const off = new AttachmentCleanupService(
        prisma(),
        storage,
        { rootDir: root, incomingDir },
        { get: (key: string) => (key === 'ATTACHMENT_ORPHAN_SWEEP' ? 'off' : undefined) } as unknown as ConfigService,
      );
      const orphan = await storeObject('quarantine', ORPHAN_MAX_AGE_MS + 60_000);
      const stale = path.join(incomingDir, randomUUID());
      await writeFile(stale, 'interrupted upload');
      await aged(stale, ago(INCOMING_MAX_AGE_MS + 60_000));

      const result = await off.sweep(now);

      expect(result).toEqual({ incomingRemoved: 1, orphansRemoved: 0, orphanPassSkipped: 'disabled' });
      expect(await storage.exists('quarantine', orphan)).toBe(true);
      expect(queryRaw).not.toHaveBeenCalled();
    });
  });

  it('runs on start-up and never lets a failure escape', async () => {
    const failing = new AttachmentCleanupService(
      {
        postAttachment: { findFirst: jest.fn(async () => Promise.reject(new Error('db down'))) },
        $queryRaw: queryRaw,
      } as unknown as PrismaService,
      storage,
      { rootDir: root, incomingDir },
    );
    await storeObject('quarantine', ORPHAN_MAX_AGE_MS + 60_000);

    expect(() => failing.onApplicationBootstrap()).not.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 50));
    failing.onModuleDestroy();
  });
});
