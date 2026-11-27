import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import sharp from './sharp';

import type { MalwareScanner, ScanVerdict } from '../../../libs/storage/malware-scanner';
import { LocalKeyProvider } from './key-provider';
import { MediaAssetsService, MAX_PENDING_PER_USER } from './media-assets.service';
import { privateMasterPath, publicVariantPath, infectedImagePath, quarantinePath } from './media-layout';
import { LocalMediaBackend, MediaStore } from './media-store';

const USER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const BASE = 'https://media.test';

interface Row {
  id: string;
  ownerUserId: string | null;
  purpose: string;
  status: string;
  version: number;
  width: number | null;
  height: number | null;
  widths: number[];
  altText: string | null;
  crop: unknown;
  rejectReason: string | null;
  attempts: number;
  created_at: Date;
  sourceBytes: number;
}

/** Just enough of Prisma for the service: an in-memory media_assets table. */
function fakePrisma() {
  const rows = new Map<string, Row>();
  const matches = (row: Row, where: Record<string, unknown>) =>
    Object.entries(where).every(([k, v]) => {
      if (v && typeof v === 'object' && 'not' in (v as object)) return row[k as keyof Row] !== (v as { not: unknown }).not;
      if (v && typeof v === 'object' && 'in' in (v as object)) return (v as { in: unknown[] }).in.includes(row[k as keyof Row]);
      return row[k as keyof Row] === v;
    });
  const prisma = {
    rows,
    mediaAsset: {
      count: async ({ where }: { where: Record<string, unknown> }) => [...rows.values()].filter((r) => matches(r, where)).length,
      create: async ({ data }: { data: Partial<Row> }) => {
        const row: Row = {
          version: 1, width: null, height: null, widths: [], altText: null, crop: null,
          rejectReason: null, attempts: 0, status: 'pending', ownerUserId: null, purpose: '', sourceBytes: 0, id: '',
          created_at: new Date(),
          ...data,
        } as Row;
        rows.set(row.id, row);
        return row;
      },
      findUnique: async ({ where }: { where: { id: string } }) => rows.get(where.id) ?? null,
      update: async ({ where, data }: { where: { id: string }; data: Partial<Row> }) => {
        const row = Object.assign(rows.get(where.id)!, data);
        return row;
      },
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Partial<Row> }) => {
        let count = 0;
        for (const row of rows.values()) if (matches(row, where)) { Object.assign(row, data); count += 1; }
        return { count };
      },
      deleteMany: async ({ where }: { where: { id: string } }) => ({ count: rows.delete(where.id) ? 1 : 0 }),
      findMany: async () => [],
    },
    // drain(): claim pending rows; purge(): deleted / orphaned rows.
    $queryRaw: async (strings: TemplateStringsArray) => {
      const sql = strings.join('?');
      if (sql.includes('UPDATE media_assets')) {
        return [...rows.values()]
          .filter((r) => r.status === 'pending')
          .slice(0, 5)
          .map((r) => ({ ...(Object.assign(r, { attempts: r.attempts + 1 })), created_at: r.created_at ?? new Date() }));
      }
      return [...rows.values()]
        .filter((r) => r.status === 'deleted' || r.ownerUserId === null)
        .map((r) => ({ id: r.id, purpose: r.purpose }));
    },
    $executeRaw: async () => 1,
  };
  return prisma;
}

class FixedScanner implements MalwareScanner {
  constructor(public verdict: ScanVerdict) {}
  async scan(): Promise<ScanVerdict> {
    return this.verdict;
  }
}

describe('MediaAssetsService', () => {
  let root: string;
  let store: MediaStore;
  let prisma: ReturnType<typeof fakePrisma>;
  let scanner: FixedScanner;
  let service: MediaAssetsService;

  const upload = async (content: Buffer, fields: Record<string, unknown> = { purpose: 'avatar' }, user = USER) => {
    const file = path.join(root, `in-${Math.random()}`);
    await writeFile(file, content);
    return service.upload(user, { path: file, size: content.length }, fields);
  };
  const photo = (w = 800, h = 600) =>
    sharp({ create: { width: w, height: h, channels: 3, background: '#3a6' } }).jpeg().toBuffer();

  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'media-svc-'));
    const backend = new LocalMediaBackend(path.join(root, 'media'));
    await backend.ensureLayout();
    store = new MediaStore(backend, new LocalKeyProvider(Buffer.alloc(32, 9)));
    prisma = fakePrisma();
    scanner = new FixedScanner('clean');
    service = new MediaAssetsService(prisma as never, store, { publicBaseUrl: BASE, incomingDir: root }, scanner);
  });
  afterEach(() => rm(root, { recursive: true, force: true }));

  it('queues an upload in encrypted quarantine, then the worker makes it ready', async () => {
    const queued = await upload(await photo(), { purpose: 'avatar', crop: '{"x":0,"y":0,"width":600,"height":600}', altText: ' Me \n at work ' });
    expect(queued.status).toBe('pending');
    expect(queued.altText).toBe('Me at work');
    expect(await store.exists(quarantinePath(queued.id))).toBe(true);

    expect(await service.drain()).toBe(1);
    const ready = await service.get(USER, queued.id);
    expect(ready.status).toBe('ready');
    expect([ready.width, ready.height]).toEqual([600, 600]);
    expect(ready.url).toBe(`${BASE}/profile-photos/${queued.id.slice(0, 2)}/${queued.id.slice(2, 4)}/${queued.id}/1/480.webp`);
    expect(await store.exists(quarantinePath(queued.id))).toBe(false);
    expect(await store.exists(privateMasterPath('avatar', queued.id))).toBe(true);
    expect(await store.exists(publicVariantPath('avatar', queued.id, 1, 160))).toBe(true);
  });

  it('refuses non-images before storing anything', async () => {
    await expect(upload(Buffer.from('%PDF-1.7'))).rejects.toThrow(/JPEG, PNG or WebP/);
    await expect(upload(await photo(), { purpose: 'banner' })).rejects.toThrow(/Unknown image type/);
    await expect(upload(await photo(), { purpose: 'avatar', crop: '{bad' })).rejects.toThrow(/crop/);
    await expect(upload(await photo(), { purpose: 'avatar', altText: 'x'.repeat(251) })).rejects.toThrow(/250/);
    expect(prisma.rows.size).toBe(0);
  });

  it('limits how many images one person can have waiting', async () => {
    for (let i = 0; i < MAX_PENDING_PER_USER; i += 1) {
      prisma.rows.set(`id${i}`, { id: `id${i}`, ownerUserId: USER, status: 'pending' } as Row);
    }
    await expect(upload(await photo())).rejects.toThrow(/still being processed/);
  });

  it('rejects infected files and keeps the raw upload only in the private infected hold', async () => {
    scanner.verdict = 'infected';
    const queued = await upload(await photo());
    await service.drain();
    const view = await service.get(USER, queued.id);
    expect(view.status).toBe('rejected');
    expect(view.message).toMatch(/can't be uploaded/);
    // Out of quarantine, kept as evidence (60 days), never in a served folder.
    expect(await store.exists(quarantinePath(queued.id))).toBe(false);
    expect(await store.exists(infectedImagePath(queued.id))).toBe(true);
    const row = prisma.rows.get(queued.id) as unknown as { sourceSha256?: string; quarantinedUntil?: Date };
    expect(row.sourceSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(row.quarantinedUntil!.getTime()).toBeGreaterThan(Date.now() + 59 * 86_400_000);
  });

  it('writes an audit row when a picture is uploaded, rejected and deleted', async () => {
    const actions: Array<{ action: string; actorId?: string; entityId?: string; newValue?: unknown }> = [];
    const audit = { logAction: async (entry: (typeof actions)[number]) => void actions.push(entry) };
    service = new MediaAssetsService(
      prisma as never, store, { publicBaseUrl: BASE, incomingDir: root }, scanner, undefined, undefined, audit as never,
    );
    scanner.verdict = 'infected';
    const bad = await upload(await photo());
    await service.drain();
    scanner.verdict = 'clean';
    const good = await upload(await photo());
    await service.drain();
    await service.remove(USER, good.id);

    expect(actions.map((a) => [a.action, a.entityId])).toEqual([
      ['media_upload', bad.id],
      ['media_rejected', bad.id],
      ['media_upload', good.id],
      ['media_delete', good.id],
    ]);
    expect(actions[0]).toMatchObject({ actorId: USER, newValue: { purpose: 'avatar' } });
    expect(actions[1]).toMatchObject({ actorId: USER, newValue: { reason: 'infected' } });
  });

  it('keeps the file pending while the scanner is unavailable', async () => {
    scanner.verdict = 'unavailable';
    const queued = await upload(await photo());
    await service.drain();
    expect((await service.get(USER, queued.id)).status).toBe('pending');
    expect(await store.exists(quarantinePath(queued.id))).toBe(true);
  });

  it('marks an image stalled after three days of outage, keeping the raw upload', async () => {
    scanner.verdict = 'unavailable';
    const queued = await upload(await photo());
    prisma.rows.get(queued.id)!.created_at = new Date(Date.now() - 4 * 86_400_000);
    await service.drain();
    expect((await service.get(USER, queued.id)).status).toBe('stalled');
    expect(await store.exists(quarantinePath(queued.id))).toBe(true);
  });

  it('rejects an image that is too small, with a plain message', async () => {
    const queued = await upload(await photo(40, 40));
    await service.drain();
    expect((await service.get(USER, queued.id)).message).toMatch(/too small/);
  });

  it('shows an image only to its owner', async () => {
    const queued = await upload(await photo());
    await expect(service.get(OTHER, queued.id)).rejects.toThrow(/not found/);
  });

  it('accepts only the owner\'s ready image of the right kind as a URL', async () => {
    const queued = await upload(await photo());
    await service.drain();
    const { url } = await service.get(USER, queued.id);
    expect(await service.resolveOwnedUrl(USER, url!, ['avatar'])).toBe(queued.id);
    await expect(service.resolveOwnedUrl(OTHER, url!, ['avatar'])).rejects.toThrow();
    await expect(service.resolveOwnedUrl(USER, url!, ['cover'])).rejects.toThrow();
    expect(await service.resolveOwnedUrl(USER, 'https://elsewhere.test/a.png', ['avatar'])).toBeNull();
  });

  it('purges every file of a deleted image', async () => {
    const queued = await upload(await photo());
    await service.drain();
    await service.remove(USER, queued.id);
    expect(await service.purge()).toBe(1);
    expect(await store.exists(privateMasterPath('avatar', queued.id))).toBe(false);
    expect(await store.exists(publicVariantPath('avatar', queued.id, 1, 160))).toBe(false);
    expect(prisma.rows.has(queued.id)).toBe(false);
  });

  it('purges images whose owner deleted their account', async () => {
    const queued = await upload(await photo());
    await service.drain();
    prisma.rows.get(queued.id)!.ownerUserId = null;
    expect(await service.purge()).toBe(1);
    expect(await store.exists(publicVariantPath('avatar', queued.id, 1, 480))).toBe(false);
  });

  describe('image fields (photo, cover, logo)', () => {
    const readyUrl = async (purpose = 'avatar', user = USER) => {
      const queued = await upload(await photo(), { purpose }, user);
      await service.drain();
      return (await service.get(user, queued.id)).url!;
    };

    it("accepts the owner's ready image and releases the one it replaces", async () => {
      const first = await readyUrl();
      await service.acceptImageField(USER, first, null, ['avatar']);
      const second = await readyUrl();
      await service.acceptImageField(USER, second, first, ['avatar']);
      const firstId = service.assetIdFromUrl(first)!;
      expect(prisma.rows.get(firstId)!.status).toBe('deleted');
    });

    it('keeps an unchanged value, even an old base64 one or a Google photo', async () => {
      await expect(service.acceptImageField(USER, 'data:image/png;base64,AAAA', 'data:image/png;base64,AAAA', ['avatar'])).resolves.toBe('data:image/png;base64,AAAA');
      await expect(service.acceptImageField(USER, 'https://lh3.googleusercontent.com/a', 'https://lh3.googleusercontent.com/a', ['avatar'])).resolves.toBe('https://lh3.googleusercontent.com/a');
    });

    it('refuses new base64 images and outside links', async () => {
      await expect(service.acceptImageField(USER, 'data:image/png;base64,AAAA', null, ['avatar'])).rejects.toThrow(/upload the image again/);
      await expect(service.acceptImageField(USER, 'https://tracker.example/pixel.png', null, ['avatar'])).rejects.toThrow(/upload the image again/);
    });

    it("refuses someone else's image and the wrong kind", async () => {
      const others = await readyUrl('avatar', OTHER);
      await expect(service.acceptImageField(USER, others, null, ['avatar'])).rejects.toThrow();
      const cover = await readyUrl('cover');
      await expect(service.acceptImageField(USER, cover, null, ['avatar'])).rejects.toThrow();
    });

    it('allows clearing and presets, releasing the old image', async () => {
      const url = await readyUrl('cover');
      await service.acceptImageField(USER, 'preset:indigo', url, ['cover']);
      expect(prisma.rows.get(service.assetIdFromUrl(url)!)!.status).toBe('deleted');
    });
  });
});
