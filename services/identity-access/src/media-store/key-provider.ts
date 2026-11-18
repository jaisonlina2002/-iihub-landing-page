import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

import { Logger } from '@nestjs/common';

/**
 * Wraps and unwraps per-file data keys (envelope encryption, Document 2 §5).
 * The key-encryption key never leaves the provider: with Cloud KMS it never
 * leaves Google's key service, and only the API's service account may use it.
 */
export interface KeyProvider {
  /** Wraps a data key with the current key-encryption key. */
  wrap(dataKey: Buffer): Promise<{ keyId: string; wrapped: Buffer }>;
  /** Unwraps a data key wrapped by `keyId` (current or an older key). */
  unwrap(keyId: string, wrapped: Buffer): Promise<Buffer>;
}

export const KEY_PROVIDER = 'MEDIA_KEY_PROVIDER';

export class KeyProviderUnavailableError extends Error {
  constructor(detail: string) {
    super(`Media encryption is unavailable: ${detail}`);
    this.name = 'KeyProviderUnavailableError';
  }
}

/**
 * A key-encryption key held in the API's environment (MEDIA_KEK, 32 bytes,
 * base64). For development, tests and as a stop-gap on staging only:
 * anyone who can read the environment can read every file, so production
 * refuses it (see `keyProviderFromEnv`).
 *
 * Rotation: set MEDIA_KEK to the new key and move the old one into
 * MEDIA_KEK_PREVIOUS (comma-separated). New files use the new key; old files
 * still open. Key ids are "local:" + the first 8 hex chars of the key's
 * SHA-256, so a wrong key is reported as a missing key, not as corruption.
 */
export class LocalKeyProvider implements KeyProvider {
  private readonly current: { id: string; key: Buffer };
  private readonly byId = new Map<string, Buffer>();

  constructor(currentKey: Buffer, previousKeys: Buffer[] = []) {
    for (const key of [currentKey, ...previousKeys]) {
      if (key.length !== 32) throw new KeyProviderUnavailableError('MEDIA_KEK must be 32 bytes (base64)');
      this.byId.set(LocalKeyProvider.idOf(key), key);
    }
    this.current = { id: LocalKeyProvider.idOf(currentKey), key: currentKey };
  }

  static idOf(key: Buffer): string {
    return `local:${createHash('sha256').update(key).digest('hex').slice(0, 8)}`;
  }

  async wrap(dataKey: Buffer): Promise<{ keyId: string; wrapped: Buffer }> {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.current.key, iv);
    const body = Buffer.concat([cipher.update(dataKey), cipher.final()]);
    return { keyId: this.current.id, wrapped: Buffer.concat([iv, body, cipher.getAuthTag()]) };
  }

  async unwrap(keyId: string, wrapped: Buffer): Promise<Buffer> {
    const key = this.byId.get(keyId);
    if (!key) throw new KeyProviderUnavailableError(`key ${keyId} is not configured`);
    if (wrapped.length !== 12 + 32 + 16) throw new KeyProviderUnavailableError('bad wrapped key');
    const decipher = createDecipheriv('aes-256-gcm', key, wrapped.subarray(0, 12));
    decipher.setAuthTag(wrapped.subarray(wrapped.length - 16));
    try {
      return Buffer.concat([decipher.update(wrapped.subarray(12, wrapped.length - 16)), decipher.final()]);
    } catch {
      throw new KeyProviderUnavailableError('wrapped key does not match');
    }
  }
}

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

/**
 * Google Cloud KMS through its REST API, authenticated with the VM's (or
 * Cloud Run's) service account from the metadata server. No client library
 * and no key file: the service account is attached to the machine, so there
 * is no secret on disk to copy.
 *
 * MEDIA_KMS_KEY = projects/<p>/locations/asia-south1/keyRings/i2hub-media/cryptoKeys/media-private-kek
 * KMS chooses the key version itself and records it inside the ciphertext, so
 * rotation needs no change here; the key id stored in each file is the key name.
 */
export class GcpKmsKeyProvider implements KeyProvider {
  private token: { value: string; expiresAt: number } | null = null;

  constructor(
    private readonly keyName: string,
    private readonly fetchImpl: FetchLike = fetch,
    private readonly metadataHost = 'http://metadata.google.internal',
  ) {
    if (!/^projects\/[^/]+\/locations\/[^/]+\/keyRings\/[^/]+\/cryptoKeys\/[^/]+$/.test(keyName)) {
      throw new KeyProviderUnavailableError('MEDIA_KMS_KEY is not a Cloud KMS key name');
    }
  }

  async wrap(dataKey: Buffer): Promise<{ keyId: string; wrapped: Buffer }> {
    const body = await this.call(this.keyName, 'encrypt', { plaintext: dataKey.toString('base64') });
    if (typeof body.ciphertext !== 'string') throw new KeyProviderUnavailableError('KMS returned no ciphertext');
    return { keyId: this.keyName, wrapped: Buffer.from(body.ciphertext, 'base64') };
  }

  async unwrap(keyId: string, wrapped: Buffer): Promise<Buffer> {
    if (keyId !== this.keyName) throw new KeyProviderUnavailableError('file was wrapped by another KMS key');
    const body = await this.call(keyId, 'decrypt', { ciphertext: wrapped.toString('base64') });
    if (typeof body.plaintext !== 'string') throw new KeyProviderUnavailableError('KMS returned no plaintext');
    return Buffer.from(body.plaintext, 'base64');
  }

  private async call(name: string, verb: 'encrypt' | 'decrypt', payload: object): Promise<Record<string, unknown>> {
    const response = await this.fetchImpl(`https://cloudkms.googleapis.com/v1/${name}:${verb}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${await this.accessToken()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) throw new KeyProviderUnavailableError(`KMS ${verb} failed (${response.status})`);
    return (await response.json()) as Record<string, unknown>;
  }

  private async accessToken(): Promise<string> {
    if (this.token && this.token.expiresAt > Date.now() + 60_000) return this.token.value;
    const response = await this.fetchImpl(
      `${this.metadataHost}/computeMetadata/v1/instance/service-accounts/default/token`,
      { headers: { 'Metadata-Flavor': 'Google' }, signal: AbortSignal.timeout(3_000) },
    );
    if (!response.ok) throw new KeyProviderUnavailableError('no service-account token');
    const body = (await response.json()) as { access_token?: string; expires_in?: number };
    if (!body.access_token) throw new KeyProviderUnavailableError('no service-account token');
    this.token = { value: body.access_token, expiresAt: Date.now() + (body.expires_in ?? 300) * 1000 };
    return this.token.value;
  }
}

/** Answers every call with an error: uploads and private reads fail closed. */
export class UnavailableKeyProvider implements KeyProvider {
  constructor(private readonly reason: string) {}
  async wrap(): Promise<never> {
    throw new KeyProviderUnavailableError(this.reason);
  }
  async unwrap(): Promise<never> {
    throw new KeyProviderUnavailableError(this.reason);
  }
}

/** Fixed, public development key. Only ever used when APP_ENV is development or test. */
const DEV_ONLY_KEK = createHash('sha256').update('i2hub-dev-only-media-kek-not-a-secret').digest();

/**
 * Which provider the service binds:
 *  - MEDIA_KMS_KEY set                    Cloud KMS (staging and production)
 *  - MEDIA_KEK set, not production        local key from the environment
 *  - development / test, nothing set      a fixed development key (with a warning)
 *  - anything else                        unavailable: uploads of private files
 *                                          and private reads fail closed, the
 *                                          rest of the service keeps running
 */
export function keyProviderFromEnv(env: NodeJS.ProcessEnv): KeyProvider {
  const logger = new Logger('MediaKeys');
  const appEnv = (env.APP_ENV ?? env.NODE_ENV ?? '').trim().toLowerCase();
  const kms = (env.MEDIA_KMS_KEY ?? '').trim();
  const kek = (env.MEDIA_KEK ?? '').trim();

  if (kms) return new GcpKmsKeyProvider(kms);

  if (kek) {
    if (appEnv === 'production') {
      logger.error('MEDIA_KEK is refused in production: set MEDIA_KMS_KEY. Private media is unavailable.');
      return new UnavailableKeyProvider('production requires Cloud KMS');
    }
    const previous = (env.MEDIA_KEK_PREVIOUS ?? '')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean)
      .map((value) => Buffer.from(value, 'base64'));
    return new LocalKeyProvider(Buffer.from(kek, 'base64'), previous);
  }

  if (appEnv === 'development' || appEnv === 'test' || appEnv === '') {
    logger.warn('Media encryption uses the fixed DEVELOPMENT key. Never use this with real data.');
    return new LocalKeyProvider(DEV_ONLY_KEK);
  }

  logger.error('No media key configured (MEDIA_KMS_KEY or MEDIA_KEK). Private media is unavailable.');
  return new UnavailableKeyProvider('no media key configured');
}

/**
 * Whether private files are encrypted (MEDIA_ENCRYPTION=on|off, default on).
 * Staging runs with it off: there the files are protected by the disk's
 * owner-only permissions, and the encryption design ships with production.
 * Production cannot switch it off: the setting is ignored there, loudly.
 */
export function encryptionFrom(env: NodeJS.ProcessEnv): boolean {
  const requested = (env.MEDIA_ENCRYPTION ?? 'on').trim().toLowerCase();
  const appEnv = (env.APP_ENV ?? '').trim().toLowerCase();
  if (requested !== 'off') return true;
  if (appEnv === 'production') {
    new Logger('MediaKeys').error('MEDIA_ENCRYPTION=off is refused in production: private files stay encrypted.');
    return true;
  }
  new Logger('MediaKeys').warn('Media encryption is OFF (MEDIA_ENCRYPTION=off). Staging/test data only.');
  return false;
}
