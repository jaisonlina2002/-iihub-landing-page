import { timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { Logger } from '@nestjs/common';

import {
  type CropRect,
  IMAGE_RULES,
  ImageRejectedError,
  type ImageRejectReason,
  type ProcessedImage,
  parseCrop,
  processImage,
} from './image-processing';
import { IMAGE_PURPOSES, type ImagePurpose } from './media-layout';
import {
  RESUME_MESSAGES,
  RESUME_UPLOAD,
  type ExtractedResumeText,
  type UploadedResume,
} from '../../profile-service/profile/resume/resume-text';
import { processResumeInChild } from '../media-processor/resume-process';

/**
 * Decoding an untrusted image is the riskiest thing the media module does: a
 * bug in the image library (libvips, libwebp, libpng, libjpeg) can let a
 * crafted file run code in the process that decodes it.
 *
 * So on staging and production the decode runs in its own container (the
 * "media processor"): no database password, no encryption key, no media disk,
 * a read-only filesystem, no Linux capabilities, a memory cap, and a network
 * that reaches only the API. The API sends it the raw bytes and gets back the
 * re-encoded master and display sizes; a file that breaks the decoder breaks
 * into an empty box.
 *
 * In development (MEDIA_PROCESSOR_URL unset) the same code runs in-process.
 */
export interface ImageProcessor {
  process(raw: Buffer, purpose: ImagePurpose, crop: CropRect | null): Promise<ProcessedImage>;
}

export const IMAGE_PROCESSOR = 'MEDIA_IMAGE_PROCESSOR';

export class LocalImageProcessor implements ImageProcessor {
  process(raw: Buffer, purpose: ImagePurpose, crop: CropRect | null): Promise<ProcessedImage> {
    return processImage(raw, purpose, crop);
  }
}

/** The processor could not be reached or answered nonsense: retry later, never "accept". */
export class ImageProcessorUnavailableError extends Error {
  constructor(detail: string) {
    super(`Image processor unavailable: ${detail}`);
    this.name = 'ImageProcessorUnavailableError';
  }
}

const REJECT_REASONS: readonly ImageRejectReason[] = [
  'too_large',
  'unsupported_type',
  'unreadable',
  'too_many_pixels',
  'too_small',
  'animated',
  'bad_crop',
];

interface WireResult {
  width: number;
  height: number;
  master: string;
  variants: Array<{ width: number; content: string }>;
}

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

/** The API's side: sends the bytes to the media processor container. */
export class RemoteImageProcessor implements ImageProcessor {
  constructor(
    private readonly baseUrl: string,
    private readonly token: string,
    private readonly fetchImpl: FetchLike = fetch,
    private readonly timeoutMs = 60_000,
  ) {}

  async process(raw: Buffer, purpose: ImagePurpose, crop: CropRect | null): Promise<ProcessedImage> {
    let response: Response;
    try {
      response = await this.fetchImpl(`${this.baseUrl.replace(/\/+$/, '')}/process`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.token}`,
          'Content-Type': 'application/octet-stream',
          'X-Image-Purpose': purpose,
          ...(crop ? { 'X-Image-Crop': JSON.stringify(crop) } : {}),
        },
        body: new Uint8Array(raw),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      throw new ImageProcessorUnavailableError((error as Error).message);
    }
    if (response.status === 422) {
      const body = (await response.json().catch(() => ({}))) as { reason?: string };
      const reason = REJECT_REASONS.find((r) => r === body.reason) ?? 'unreadable';
      throw new ImageRejectedError(reason);
    }
    if (!response.ok) throw new ImageProcessorUnavailableError(`status ${response.status}`);
    const body = (await response.json()) as WireResult;
    if (
      !Number.isInteger(body.width) ||
      !Number.isInteger(body.height) ||
      typeof body.master !== 'string' ||
      !Array.isArray(body.variants)
    ) {
      throw new ImageProcessorUnavailableError('malformed answer');
    }
    return {
      width: body.width,
      height: body.height,
      master: Buffer.from(body.master, 'base64'),
      variants: body.variants.map((v) => ({ width: v.width, content: Buffer.from(v.content, 'base64') })),
    };
  }
}

// ---------------------------------------------------------------------------
// The processor container's side.
// ---------------------------------------------------------------------------

function sameToken(given: string | undefined, expected: string): boolean {
  const a = Buffer.from(given ?? '');
  const b = Buffer.from(`Bearer ${expected}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

function readBody(request: IncomingMessage, limit: number): Promise<Buffer | null> {
  return new Promise((resolve, reject) => {
    const parts: Buffer[] = [];
    let size = 0;
    request.on('data', (part: Buffer) => {
      size += part.length;
      if (size > limit) {
        request.destroy();
        resolve(null);
        return;
      }
      parts.push(part);
    });
    request.on('end', () => resolve(Buffer.concat(parts)));
    request.on('error', reject);
  });
}

class ResumeBodyError extends Error {
  constructor(readonly status: 408 | 413) {
    super(status === 413 ? 'Resume upload too large' : 'Resume upload timed out');
  }
}

function readResumeBody(request: IncomingMessage, timeoutMs: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const parts: Buffer[] = [];
    let size = 0;
    const cleanup = () => {
      clearTimeout(timer);
      request.off('data', onData);
      request.off('end', onEnd);
      request.off('aborted', onAborted);
      request.off('error', onError);
    };
    const fail = (error: Error) => {
      cleanup();
      request.pause();
      reject(error);
    };
    const onData = (part: Buffer) => {
      size += part.length;
      if (size > RESUME_UPLOAD.MAX_BYTES) return fail(new ResumeBodyError(413));
      parts.push(part);
    };
    const onEnd = () => {
      cleanup();
      resolve(Buffer.concat(parts, size));
    };
    const onAborted = () => fail(new Error('Resume upload disconnected'));
    const onError = (error: Error) => fail(error);
    const timer = setTimeout(() => fail(new ResumeBodyError(408)), timeoutMs);
    request.on('data', onData);
    request.on('end', onEnd);
    request.on('aborted', onAborted);
    request.on('error', onError);
  });
}

export interface ProcessorServerOptions {
  token: string;
  /** Images waiting beyond this are refused with 503; the API retries later. */
  maxQueue?: number;
  process?: (raw: Buffer, purpose: ImagePurpose, crop: CropRect | null) => Promise<ProcessedImage>;
  /** Reads a resume's text (pdf-parse, mammoth): the other untrusted-file job. */
  resumeText?: (file: UploadedResume) => Promise<ExtractedResumeText>;
  resumeReadTimeoutMs?: number;
}

/** A Nest HttpException's status and message, without importing Nest here. */
function httpError(error: unknown): { status: number; message: string } | null {
  const e = error as { getStatus?: () => number; message?: unknown };
  if (typeof e?.getStatus !== 'function') return null;
  const status = e.getStatus();
  return status >= 400 && status < 500 && typeof e.message === 'string' ? { status, message: e.message } : null;
}

/**
 * POST /process   raw image bytes; X-Image-Purpose, optional X-Image-Crop;
 *                 Authorization: Bearer <MEDIA_PROCESSOR_TOKEN>
 *   200 { width, height, master, variants[] }  (base64)
 *   422 { reason }   the image breaks a rule (ImageRejectedError)
 * POST /resume-text  raw resume bytes (PDF or .docx); X-File-Name and
 *                 X-File-Type (URI-encoded); same Authorization
 *   200 { text, kind }
 *   400/413 { message }   the file is refused (same messages as the API's)
 * GET /health      200
 * One job at a time: decoding is CPU- and memory-heavy, and the container
 * has a memory cap.
 */
export function createProcessorServer(options: ProcessorServerOptions): Server {
  const run = options.process ?? processImage;
  const readResume = options.resumeText ?? processResumeInChild;
  const maxQueue = options.maxQueue ?? 10;
  let chain: Promise<unknown> = Promise.resolve();
  let waiting = 0;

  return createServer((request, response) => {
    const send = (status: number, body: object) => {
      const text = JSON.stringify(body);
      response.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text) });
      response.end(text);
    };
    void (async () => {
      if (request.method === 'GET' && request.url === '/health') return send(200, { ok: true });
      if (request.method !== 'POST' || (request.url !== '/process' && request.url !== '/resume-text')) return send(404, {});
      if (!sameToken(request.headers.authorization, options.token)) return send(401, {});
      if (request.url === '/resume-text') {
        const closeAfterReply = () => {
          response.setHeader('Connection', 'close');
          response.once('finish', () => request.destroy());
        };
        if (waiting >= maxQueue) {
          closeAfterReply();
          return send(503, {});
        }
        waiting += 1;
        try {
          let raw: Buffer;
          try {
            raw = await readResumeBody(request, options.resumeReadTimeoutMs ?? 10_000);
          } catch (error) {
            if (error instanceof ResumeBodyError) {
              closeAfterReply();
              return send(error.status, error.status === 413 ? { message: RESUME_MESSAGES.TOO_LARGE } : {});
            }
            throw error;
          }
          const decode = (h: string | string[] | undefined) => {
            try { return decodeURIComponent(String(h ?? '')); } catch { return ''; }
          };
          const file: UploadedResume = {
            buffer: raw,
            originalname: decode(request.headers['x-file-name']),
            mimetype: decode(request.headers['x-file-type']),
            size: raw.length,
          };
          const queuedAt = Date.now();
          const job = chain.then(() => {
            if (response.destroyed || Date.now() - queuedAt > 5_000) {
              throw new Error('Resume processing queue unavailable');
            }
            return readResume(file);
          });
          chain = job.catch(() => undefined);
          const result = await job;
          if (!response.destroyed) send(200, { text: result.text, kind: result.kind, ...(result.links ? { links: result.links } : {}) });
        } catch (error) {
          if (response.destroyed) return;
          const refused = httpError(error);
          if (refused) send(refused.status, { message: refused.message });
          else {
            new Logger('ResumeProcessor').error('resume.processing.failed');
            send(500, {});
          }
        } finally {
          waiting -= 1;
        }
        return;
      }
      const purpose = request.headers['x-image-purpose'] as ImagePurpose;
      if (!IMAGE_PURPOSES.includes(purpose)) return send(400, {});
      let crop: CropRect | null;
      try {
        crop = parseCrop(request.headers['x-image-crop']);
      } catch {
        return send(422, { reason: 'bad_crop' });
      }
      const raw = await readBody(request, IMAGE_RULES.MAX_BYTES);
      if (!raw) return send(422, { reason: 'too_large' });
      if (waiting >= maxQueue) return send(503, {});
      waiting += 1;
      const job = chain.then(() => run(raw, purpose, crop));
      chain = job.catch(() => undefined);
      try {
        const result = await job;
        send(200, {
          width: result.width,
          height: result.height,
          master: result.master.toString('base64'),
          variants: result.variants.map((v) => ({ width: v.width, content: v.content.toString('base64') })),
        });
      } catch (error) {
        if (error instanceof ImageRejectedError) send(422, { reason: error.reason });
        else send(500, {});
      } finally {
        waiting -= 1;
      }
    })().catch(() => {
      if (!response.headersSent) send(500, {});
    });
  });
}
