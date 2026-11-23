import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { Readable, Transform, type TransformCallback } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import type { KeyProvider } from './key-provider';

/**
 * App-level envelope encryption for private media
 * (docs/architecture/media/02-storage-infrastructure-cost.md §5).
 *
 * Every file gets its own random 256-bit data key. The file is encrypted with
 * it (AES-256-GCM, in 64 KiB chunks), and the data key is wrapped by the key
 * provider (Cloud KMS in staging/production). Only the wrapped key is stored,
 * inside the file's own header. Copying a file, a disk or a backup therefore
 * gives scrambled bytes: reading it also needs permission to use the KMS key,
 * which only the API's service account has.
 *
 * Why chunks: a single GCM tag over a 50 MB file is only checked at the very
 * end, after the plaintext has already been streamed to a reader. Here every
 * 64 KiB chunk carries its own tag and is checked before a byte of it is
 * released, and the last chunk is marked so a cut-short file is refused too.
 *
 * File format (version 1):
 *   "I2HM" | 0x01 | keyIdLen u8 | keyId | wrappedLen u16 | wrappedKey | noncePrefix(7) | chunkSize u32
 *   then chunks: ciphertext(<= chunkSize) | tag(16)
 *   nonce(12) = noncePrefix(7) | chunkIndex u32 | lastFlag u8
 *   AAD for every chunk = the whole header
 */

export const ENVELOPE_MAGIC = Buffer.from('I2HM', 'ascii');
export const ENVELOPE_VERSION = 1;
export const DEFAULT_CHUNK_SIZE = 64 * 1024;
const TAG_BYTES = 16;
const NONCE_PREFIX_BYTES = 7;
const MAX_CHUNK_INDEX = 0xffffffff;

export class EnvelopeFormatError extends Error {
  constructor(detail: string) {
    super(`Encrypted media is not readable: ${detail}`);
    this.name = 'EnvelopeFormatError';
  }
}

function nonceFor(prefix: Buffer, index: number, last: boolean): Buffer {
  if (index > MAX_CHUNK_INDEX) throw new EnvelopeFormatError('file too large');
  const nonce = Buffer.alloc(12);
  prefix.copy(nonce, 0);
  nonce.writeUInt32BE(index, NONCE_PREFIX_BYTES);
  nonce.writeUInt8(last ? 1 : 0, 11);
  return nonce;
}

function buildHeader(keyId: string, wrapped: Buffer, prefix: Buffer, chunkSize: number): Buffer {
  const keyIdBytes = Buffer.from(keyId, 'utf8');
  if (keyIdBytes.length === 0 || keyIdBytes.length > 255) throw new EnvelopeFormatError('bad key id');
  if (wrapped.length === 0 || wrapped.length > 0xffff) throw new EnvelopeFormatError('bad wrapped key');
  const fixed = Buffer.alloc(1 + 1);
  fixed.writeUInt8(ENVELOPE_VERSION, 0);
  fixed.writeUInt8(keyIdBytes.length, 1);
  const wrappedLen = Buffer.alloc(2);
  wrappedLen.writeUInt16BE(wrapped.length, 0);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(chunkSize, 0);
  return Buffer.concat([ENVELOPE_MAGIC, fixed, keyIdBytes, wrappedLen, wrapped, prefix, size]);
}

interface ParsedHeader {
  header: Buffer;
  keyId: string;
  wrapped: Buffer;
  prefix: Buffer;
  chunkSize: number;
}

/** Returns null while more bytes are needed. */
function tryParseHeader(buffer: Buffer): ParsedHeader | null {
  if (buffer.length < 6) return null;
  if (!buffer.subarray(0, 4).equals(ENVELOPE_MAGIC)) throw new EnvelopeFormatError('not an encrypted media file');
  if (buffer.readUInt8(4) !== ENVELOPE_VERSION) throw new EnvelopeFormatError('unsupported version');
  const keyIdLen = buffer.readUInt8(5);
  let offset = 6;
  if (buffer.length < offset + keyIdLen + 2) return null;
  const keyId = buffer.subarray(offset, offset + keyIdLen).toString('utf8');
  offset += keyIdLen;
  const wrappedLen = buffer.readUInt16BE(offset);
  offset += 2;
  if (buffer.length < offset + wrappedLen + NONCE_PREFIX_BYTES + 4) return null;
  const wrapped = Buffer.from(buffer.subarray(offset, offset + wrappedLen));
  offset += wrappedLen;
  const prefix = Buffer.from(buffer.subarray(offset, offset + NONCE_PREFIX_BYTES));
  offset += NONCE_PREFIX_BYTES;
  const chunkSize = buffer.readUInt32BE(offset);
  offset += 4;
  if (chunkSize < 1024 || chunkSize > 16 * 1024 * 1024) throw new EnvelopeFormatError('bad chunk size');
  return { header: Buffer.from(buffer.subarray(0, offset)), keyId, wrapped, prefix, chunkSize };
}

/**
 * A stream that encrypts what is piped into it. Created asynchronously because
 * the data key is wrapped by the key provider first.
 */
export async function createEncryptStream(
  keys: KeyProvider,
  chunkSize = DEFAULT_CHUNK_SIZE,
): Promise<Transform> {
  const dataKey = randomBytes(32);
  const { keyId, wrapped } = await keys.wrap(dataKey);
  const prefix = randomBytes(NONCE_PREFIX_BYTES);
  const header = buildHeader(keyId, wrapped, prefix, chunkSize);
  let pending = Buffer.alloc(0);
  let index = 0;
  let headerSent = false;

  const sealChunk = (plain: Buffer, last: boolean): Buffer => {
    const cipher = createCipheriv('aes-256-gcm', dataKey, nonceFor(prefix, index, last));
    cipher.setAAD(header);
    const body = Buffer.concat([cipher.update(plain), cipher.final()]);
    index += 1;
    return Buffer.concat([body, cipher.getAuthTag()]);
  };

  return new Transform({
    transform(chunk: Buffer, _encoding, done: TransformCallback) {
      try {
        if (!headerSent) {
          this.push(header);
          headerSent = true;
        }
        pending = Buffer.concat([pending, chunk]);
        // Keep at least one byte back: only flush() knows which chunk is last.
        while (pending.length > chunkSize) {
          this.push(sealChunk(pending.subarray(0, chunkSize), false));
          pending = pending.subarray(chunkSize);
        }
        done();
      } catch (error) {
        done(error as Error);
      }
    },
    flush(done: TransformCallback) {
      try {
        if (!headerSent) this.push(header);
        this.push(sealChunk(pending, true));
        dataKey.fill(0);
        done();
      } catch (error) {
        done(error as Error);
      }
    },
  });
}

/**
 * A stream that decrypts an envelope piped into it. Every chunk is
 * authenticated before any of its bytes are released; a changed, reordered,
 * truncated or extended file fails with EnvelopeFormatError.
 */
export function createDecryptStream(keys: KeyProvider): Transform {
  let buffer = Buffer.alloc(0);
  let parsed: ParsedHeader | null = null;
  let dataKey: Buffer | null = null;
  let index = 0;
  let finished = false;

  const openChunk = (sealed: Buffer, last: boolean): Buffer => {
    if (!parsed || !dataKey) throw new EnvelopeFormatError('header missing');
    if (sealed.length < TAG_BYTES) throw new EnvelopeFormatError('truncated');
    const body = sealed.subarray(0, sealed.length - TAG_BYTES);
    const tag = sealed.subarray(sealed.length - TAG_BYTES);
    const decipher = createDecipheriv('aes-256-gcm', dataKey, nonceFor(parsed.prefix, index, last));
    decipher.setAAD(parsed.header);
    decipher.setAuthTag(tag);
    try {
      const plain = Buffer.concat([decipher.update(body), decipher.final()]);
      index += 1;
      return plain;
    } catch {
      throw new EnvelopeFormatError('authentication failed');
    }
  };

  const drainFullChunks = (stream: Transform) => {
    if (!parsed) return;
    const sealedSize = parsed.chunkSize + TAG_BYTES;
    // A full-size chunk might be the last one; only flush() can tell.
    while (buffer.length > sealedSize) {
      stream.push(openChunk(buffer.subarray(0, sealedSize), false));
      buffer = buffer.subarray(sealedSize);
    }
  };

  return new Transform({
    transform(chunk: Buffer, _encoding, done: TransformCallback) {
      if (finished) return done(new EnvelopeFormatError('data after end'));
      buffer = Buffer.concat([buffer, chunk]);
      const run = async () => {
        if (!parsed) {
          const header = tryParseHeader(buffer);
          if (!header) return;
          parsed = header;
          buffer = buffer.subarray(header.header.length);
          dataKey = await keys.unwrap(header.keyId, header.wrapped);
          if (dataKey.length !== 32) throw new EnvelopeFormatError('bad data key');
        }
        drainFullChunks(this);
      };
      run().then(() => done(), (error: Error) => done(error));
    },
    flush(done: TransformCallback) {
      try {
        if (!parsed || !dataKey) throw new EnvelopeFormatError('truncated header');
        if (buffer.length > parsed.chunkSize + TAG_BYTES) throw new EnvelopeFormatError('bad final chunk');
        this.push(openChunk(buffer, true));
        finished = true;
        dataKey.fill(0);
        done();
      } catch (error) {
        done(error as Error);
      }
    },
  });
}

async function collect(source: Readable): Promise<Buffer> {
  const parts: Buffer[] = [];
  for await (const part of source) parts.push(Buffer.isBuffer(part) ? part : Buffer.from(part));
  return Buffer.concat(parts);
}

export async function encryptBuffer(keys: KeyProvider, plain: Buffer): Promise<Buffer> {
  const encrypt = await createEncryptStream(keys);
  const out: Buffer[] = [];
  encrypt.on('data', (part: Buffer) => out.push(part));
  await pipeline(Readable.from([plain]), encrypt);
  return Buffer.concat(out);
}

export async function decryptBuffer(keys: KeyProvider, sealed: Buffer): Promise<Buffer> {
  return collect(Readable.from([sealed]).pipe(createDecryptStream(keys)));
}
