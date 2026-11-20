import { mkdtemp, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';

import { decryptBuffer, encryptBuffer, EnvelopeFormatError } from './envelope-crypto';
import { encryptionFrom, GcpKmsKeyProvider, keyProviderFromEnv, LocalKeyProvider, UnavailableKeyProvider } from './key-provider';
import {
  assertMediaPath,
  InvalidMediaPathError,
  isPublicArea,
  parsePublicImagePath,
  privateDocumentPath,
  privateMasterPath,
  publicVariantPath,
  publicVariantUrl,
  quarantinePath,
} from './media-layout';
import { LocalMediaBackend, MediaObjectNotFoundError, MediaStore, MediaStoreFullError } from './media-store';

const ID = '3fa85f64-5717-4562-b3fc-2c963f66afa6';
const key = (n: number) => Buffer.alloc(32, n);

describe('media layout', () => {
  it('builds the documented paths', () => {
    expect(quarantinePath(ID)).toBe(`system/ingest/quarantine/${ID}`);
    expect(privateMasterPath('avatar', ID)).toBe(`images/profile-photos/original/3f/a8/${ID}.webp`);
    expect(privateMasterPath('org-cover', ID)).toBe(`images/org-covers/original/3f/a8/${ID}.webp`);
    expect(privateDocumentPath('resume', ID)).toBe(`documents/resumes/3f/a8/${ID}`);
    expect(privateDocumentPath('post-document', ID)).toBe(`documents/post-documents/3f/a8/${ID}`);
    expect(publicVariantPath('post-image', ID, 2, 480)).toBe(`images/post-images/display/3f/a8/${ID}/2/480.webp`);
    expect(publicVariantUrl('https://media.example/', 'cover', ID, 1, 960)).toBe(
      `https://media.example/profile-covers/3f/a8/${ID}/1/960.webp`,
    );
  });

  it.each([
    '../etc/passwd',
    `images/profile-photos/display/3f/a8/${ID}/1/123.webp`,
    `images/profile-photos/original/3f/a8/${ID}.png`,
    `profile-photos/original/3f/a8/${ID}.webp`,
    `secrets/original/3f/a8/${ID}.webp`,
    `documents/resumes/display/3f/a8/${ID}/1/160.webp`,
    `/ingest/quarantine/${ID}`,
    `ingest/quarantine/${ID}/../../x`,
    `link-previews/x`,
  ])('refuses %s', (value) => {
    expect(() => assertMediaPath(value)).toThrow(InvalidMediaPathError);
  });

  it('refuses non-uuid ids and unknown widths', () => {
    expect(() => quarantinePath('../x')).toThrow(InvalidMediaPathError);
    expect(() => publicVariantPath('avatar', ID, 1, 333)).toThrow(InvalidMediaPathError);
    expect(() => publicVariantPath('avatar', ID, 0, 160)).toThrow(InvalidMediaPathError);
  });

  it('serves only display folders, never originals or documents', () => {
    expect(isPublicArea(publicVariantPath('avatar', ID, 1, 160))).toBe(true);
    expect(isPublicArea(privateMasterPath('avatar', ID))).toBe(false);
    expect(isPublicArea(privateDocumentPath('resume', ID))).toBe(false);
  });

  it('reads a public URL path back, and refuses a wrong shard or folder', () => {
    expect(parsePublicImagePath(`org-logos/3f/a8/${ID}/1/160.webp`)).toEqual({ purpose: 'org-logo', id: ID, version: 1, width: 160 });
    expect(parsePublicImagePath(`org-logos/aa/bb/${ID}/1/160.webp`)).toBeNull();
    expect(parsePublicImagePath(`resumes/3f/a8/${ID}/1/160.webp`)).toBeNull();
  });
});

describe('envelope encryption', () => {
  const keys = new LocalKeyProvider(key(1));

  it.each([0, 1, 64 * 1024 - 1, 64 * 1024, 64 * 1024 + 1, 300_000])('round-trips %i bytes', async (size) => {
    const plain = Buffer.alloc(size, 7);
    if (size) plain.writeUInt8(9, size - 1);
    const sealed = await encryptBuffer(keys, plain);
    expect(sealed.includes(Buffer.alloc(Math.min(size, 64), 7)) && size >= 64).toBe(false);
    expect((await decryptBuffer(keys, sealed)).equals(plain)).toBe(true);
  });

  it('refuses a changed byte, a cut-short file and an extended file', async () => {
    const sealed = await encryptBuffer(keys, Buffer.alloc(200_000, 3));
    const flipped = Buffer.from(sealed);
    flipped[flipped.length - 100] ^= 1;
    await expect(decryptBuffer(keys, flipped)).rejects.toThrow(EnvelopeFormatError);
    // Drop the final chunk entirely: the remaining last chunk is not marked last.
    const truncated = sealed.subarray(0, sealed.length - (200_000 - 3 * 65536) - 16);
    await expect(decryptBuffer(keys, truncated)).rejects.toThrow(EnvelopeFormatError);
    await expect(decryptBuffer(keys, Buffer.concat([sealed, Buffer.alloc(20)]))).rejects.toThrow(EnvelopeFormatError);
  });

  it('refuses a file wrapped by another key, but opens it after rotation', async () => {
    const sealed = await encryptBuffer(new LocalKeyProvider(key(2)), Buffer.from('resume'));
    await expect(decryptBuffer(keys, sealed)).rejects.toThrow(/not configured/);
    const rotated = new LocalKeyProvider(key(3), [key(2)]);
    expect((await decryptBuffer(rotated, sealed)).toString()).toBe('resume');
  });

  it('refuses something that is not an envelope', async () => {
    await expect(decryptBuffer(keys, Buffer.from('plain text file'))).rejects.toThrow(EnvelopeFormatError);
  });
});

describe('key provider selection', () => {
  it('uses Cloud KMS when a key name is set', () => {
    expect(
      keyProviderFromEnv({ MEDIA_KMS_KEY: 'projects/p/locations/asia-south1/keyRings/r/cryptoKeys/k' }),
    ).toBeInstanceOf(GcpKmsKeyProvider);
  });
  it('refuses a local key in production', () => {
    expect(keyProviderFromEnv({ APP_ENV: 'production', MEDIA_KEK: key(1).toString('base64') })).toBeInstanceOf(
      UnavailableKeyProvider,
    );
  });
  it('fails closed on staging with no key', () => {
    expect(keyProviderFromEnv({ APP_ENV: 'staging' })).toBeInstanceOf(UnavailableKeyProvider);
  });
  it('uses the local key outside production', () => {
    expect(keyProviderFromEnv({ APP_ENV: 'staging', MEDIA_KEK: key(1).toString('base64') })).toBeInstanceOf(
      LocalKeyProvider,
    );
  });
});

describe('Cloud KMS provider', () => {
  it('wraps and unwraps through the REST API with a metadata-server token', async () => {
    const calls: string[] = [];
    const fakeFetch = async (url: string, init?: RequestInit) => {
      calls.push(url);
      if (url.includes('/token')) return new Response(JSON.stringify({ access_token: 't', expires_in: 3600 }));
      const body = JSON.parse(String(init?.body));
      expect((init!.headers as Record<string, string>).Authorization).toBe('Bearer t');
      if (url.endsWith(':encrypt')) {
        return new Response(JSON.stringify({ ciphertext: Buffer.from(`W${body.plaintext}`).toString('base64') }));
      }
      const inner = Buffer.from(body.ciphertext, 'base64').toString().slice(1);
      return new Response(JSON.stringify({ plaintext: inner }));
    };
    const name = 'projects/p/locations/asia-south1/keyRings/i2hub-media/cryptoKeys/media-private-kek';
    const kms = new GcpKmsKeyProvider(name, fakeFetch as typeof fetch, 'http://meta');
    const sealed = await encryptBuffer(kms, Buffer.from('private'));
    expect((await decryptBuffer(kms, sealed)).toString()).toBe('private');
    expect(calls.filter((c) => c.includes('/token'))).toHaveLength(1); // token cached
  });

  it('fails closed when KMS refuses', async () => {
    const fakeFetch = async (url: string) =>
      url.includes('/token') ? new Response(JSON.stringify({ access_token: 't' })) : new Response('no', { status: 403 });
    const kms = new GcpKmsKeyProvider('projects/p/locations/l/keyRings/r/cryptoKeys/k', fakeFetch as typeof fetch);
    await expect(encryptBuffer(kms, Buffer.from('x'))).rejects.toThrow(/KMS encrypt failed \(403\)/);
  });
});

describe('MediaStore on the local disk', () => {
  let root: string;
  let store: MediaStore;
  const keys = new LocalKeyProvider(key(5));

  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'media-'));
    const backend = new LocalMediaBackend(root);
    await backend.ensureLayout();
    store = new MediaStore(backend, keys);
  });
  afterEach(() => rm(root, { recursive: true, force: true }));

  it('encrypts private files at rest and returns them readable', async () => {
    const target = privateMasterPath('cover', ID);
    await store.put(target, Buffer.from('secret pixels'));
    const onDisk = await readFile(path.join(root, ...target.split('/')));
    expect(onDisk.includes(Buffer.from('secret pixels'))).toBe(false);
    expect((await store.readBuffer(target)).toString()).toBe('secret pixels');
    if (process.platform !== 'win32') {
      expect((await stat(path.join(root, ...target.split('/')))).mode & 0o777).toBe(0o600);
    }
  });

  it('stores public display sizes as they are, group-readable', async () => {
    const target = publicVariantPath('avatar', ID, 1, 160);
    await store.put(target, Buffer.from('webp'));
    expect((await readFile(path.join(root, ...target.split('/')))).toString()).toBe('webp');
    if (process.platform !== 'win32') {
      expect((await stat(path.join(root, ...target.split('/')))).mode & 0o777).toBe(0o640);
    }
    await store.removeDirectory(`images/profile-photos/display/3f/a8/${ID}/`);
    expect(await store.exists(target)).toBe(false);
  });

  it('streams in and reports missing objects', async () => {
    await store.put(quarantinePath(ID), Readable.from([Buffer.from('a'), Buffer.from('b')]));
    expect((await store.readBuffer(quarantinePath(ID))).toString()).toBe('ab');
    await store.remove(quarantinePath(ID));
    await expect(store.read(quarantinePath(ID))).rejects.toThrow(MediaObjectNotFoundError);
  });

  it('does not follow a planted symlink', async () => {
    if (process.platform === 'win32') return;
    const outside = path.join(root, 'outside.txt');
    await writeFile(outside, 'x');
    const target = publicVariantPath('avatar', ID, 1, 480);
    await store.put(target, Buffer.from('real'));
    await rm(path.join(root, ...target.split('/')));
    await symlink(outside, path.join(root, ...target.split('/')));
    await expect(store.read(target)).rejects.toThrow(MediaObjectNotFoundError);
  });

  it('refuses new uploads when the disk is nearly full', async () => {
    const full = new MediaStore(
      { ...new LocalMediaBackend(root), usedRatio: async () => 0.93 } as unknown as LocalMediaBackend,
      keys,
      { refuseUploadsAtRatio: 0.9 },
    );
    await expect(full.assertRoomForUpload()).rejects.toThrow(MediaStoreFullError);
    await expect(store.assertRoomForUpload()).resolves.toBeUndefined();
  });

  it('lists quarantine files for the stale sweep', async () => {
    await store.put(quarantinePath(ID), Buffer.from('x'));
    expect((await store.backend.listQuarantine()).map((e) => e.id)).toEqual([ID]);
  });
});

describe('encryption setting (staging off, production always on)', () => {
  it('is on by default and can be switched off outside production only', () => {
    expect(encryptionFrom({})).toBe(true);
    expect(encryptionFrom({ APP_ENV: 'staging', MEDIA_ENCRYPTION: 'off' })).toBe(false);
    expect(encryptionFrom({ APP_ENV: 'production', MEDIA_ENCRYPTION: 'off' })).toBe(true);
  });

  it('with encryption off, stores private files as they are and needs no key', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'media-plain-'));
    try {
      const backend = new LocalMediaBackend(root);
      await backend.ensureLayout();
      const store = new MediaStore(backend, new UnavailableKeyProvider('off'), { refuseUploadsAtRatio: 0.9, encrypt: false });
      const target = privateMasterPath('avatar', ID);
      await store.put(target, Buffer.from('pixels'));
      expect((await readFile(path.join(root, ...target.split('/')))).toString()).toBe('pixels');
      expect((await store.readBuffer(target)).toString()).toBe('pixels');
      if (process.platform !== 'win32') {
        expect((await stat(path.join(root, ...target.split('/')))).mode & 0o777).toBe(0o600);
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
