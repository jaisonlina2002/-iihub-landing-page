import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';

import { jest } from '@jest/globals';

import type { PrismaService } from '../../prisma/prisma.service';
import { LocalObjectStorage } from '../../storage/local-object-storage';
import type { StorageArea } from '../../storage/object-storage';
import {
  AttachmentCleanupService,
  INCOMING_MAX_AGE_MS,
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
    service = new AttachmentCleanupService(
      { postAttachment: { findFirst } } as unknown as PrismaService,
      storage,
      { rootDir: root, incomingDir },
    );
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

  it('keeps infected objects - their retention is a security decision', async () => {
    const infected = await storeObject('infected', ORPHAN_MAX_AGE_MS * 10);

    await service.sweep(now);

    expect(await storage.exists('infected', infected)).toBe(true);
  });

  it('copes with no incoming directory yet', async () => {
    await rm(incomingDir, { recursive: true });
    await expect(service.sweep(now)).resolves.toEqual({ incomingRemoved: 0, orphansRemoved: 0 });
  });

  it('runs on start-up and never lets a failure escape', async () => {
    const failing = new AttachmentCleanupService(
      {
        postAttachment: { findFirst: jest.fn(async () => Promise.reject(new Error('db down'))) },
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
