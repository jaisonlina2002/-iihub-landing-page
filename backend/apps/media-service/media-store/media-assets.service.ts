import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Readable } from 'node:stream';

import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';

import { AuditService } from '../../../libs/audit/audit.service';
import { Prisma } from '../../../libs/database/generated/prisma/client';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import type Redis from 'ioredis';

import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { MALWARE_SCANNER, scanWithEvidence, type MalwareScanner } from '../../../libs/storage/malware-scanner';
import { backupActive, infectedHoldUntil, sha256Hex, type ScanEvidence } from '../../../libs/storage/quarantine';
import { IMAGE_RULES, ImageRejectedError, parseCrop, sniffImageType } from './image-processing';
import { IMAGE_PROCESSOR, type ImageProcessor, ImageProcessorUnavailableError, LocalImageProcessor } from './image-processor';
import { KeyProviderUnavailableError } from './key-provider';
import {
  IMAGE_PURPOSES,
  type ImagePurpose,
  infectedImagePath,
  parsePublicImagePath,
  privateMasterPath,
  publicVariantPath,
  publicVariantPrefix,
  publicVariantUrl,
  quarantinePath,
} from './media-layout';
import { MediaStore, MediaStoreFullError } from './media-store';
import { MEDIA_URL_SIGNER, MediaUrlSigner } from './media-url-signer';

export const MEDIA_STORE = 'MEDIA_STORE';
export const MEDIA_CONFIG = 'MEDIA_CONFIG';

export interface MediaConfig {
  /** The media host the public display sizes are served from (no trailing slash). */
  publicBaseUrl: string;
  /** Where multer writes the raw request body before it is checked. */
  incomingDir: string;
}

export const MEDIA_MESSAGES = {
  NO_FILE: 'Choose an image to upload.',
  BAD_PURPOSE: 'Unknown image type.',
  TOO_LARGE: 'Images can be at most 20 MB.',
  UNSUPPORTED: 'Use a JPEG, PNG or WebP image.',
  BAD_CROP: 'The crop area is not valid for this image.',
  ALT_TOO_LONG: 'Alt text can be at most 250 characters.',
  TOO_MANY_PENDING: 'Too many images are still being processed. Please wait a moment.',
  STORAGE_FULL: 'Uploads are paused for maintenance. Please try again later.',
  UNAVAILABLE: 'Image upload is unavailable right now. Please try again.',
  NOT_FOUND: 'Image not found.',
  UPLOAD_AGAIN: 'Please upload the image again.',
} as const;

/** Plain words for the reasons an image can be refused, safe to show the uploader. */
export const REJECT_MESSAGES: Record<string, string> = {
  too_large: MEDIA_MESSAGES.TOO_LARGE,
  unsupported_type: MEDIA_MESSAGES.UNSUPPORTED,
  unreadable: 'This image could not be read. Try another file.',
  too_many_pixels: 'This image is too large (over 40 megapixels).',
  too_small: 'This image is too small (at least 64 × 64 pixels).',
  animated: 'Animated images are not supported.',
  bad_crop: MEDIA_MESSAGES.BAD_CROP,
  infected: "This file can't be uploaded. Try another one.",
  processing_failed: 'This image could not be processed. Please upload again.',
};

/** Per person: images still waiting for the worker (stops queue flooding). */
export const MAX_PENDING_PER_USER = 20;
/** Worker settings. */
export const WORKER_BATCH = 5;
/** An outage is retried for three days before the row becomes 'stalled'. */
export const STALL_AFTER_MS = 3 * 86_400_000;
export const MAX_PROCESSING_ATTEMPTS = 5;
export const PURGE_BATCH = 100;
export const STALE_QUARANTINE_MS = 24 * 60 * 60_000;

export interface MediaAssetView {
  id: string;
  purpose: ImagePurpose;
  status: 'pending' | 'ready' | 'rejected' | 'stalled';
  width: number | null;
  height: number | null;
  altText: string | null;
  /** Display sizes by width, only when ready. */
  urls: Record<string, string>;
  /** The size to store as a profile photo, cover or logo URL. */
  url: string | null;
  rejectReason: string | null;
  message: string | null;
}

interface AssetRow {
  id: string;
  ownerUserId: string | null;
  purpose: string;
  status: string;
  version: number;
  width: number | null;
  height: number | null;
  widths: number[];
  altText: string | null;
  rejectReason: string | null;
}

/** The width saved into avatar_url / cover_url / logo_url for each purpose. */
const PRIMARY_WIDTH: Record<ImagePurpose, number> = {
  avatar: 480,
  'org-logo': 480,
  'inst-logo': 480,
  cover: 1600,
  'org-cover': 1600,
  'inst-cover': 1600,
  'post-image': 960,
};

export interface IncomingImage {
  path: string;
  size: number;
}

function cleanAlt(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw new BadRequestException(MEDIA_MESSAGES.ALT_TOO_LONG);
  // Plain text only: control characters removed, whitespace collapsed.
  const printable = Array.from(value, (ch) => {
    const code = ch.charCodeAt(0);
    return code < 0x20 || code === 0x7f ? ' ' : ch;
  }).join('');
  const text = printable.replace(/\s+/g, ' ').trim();
  if (text.length > IMAGE_RULES.ALT_MAX) throw new BadRequestException(MEDIA_MESSAGES.ALT_TOO_LONG);
  return text || null;
}

@Injectable()
export class MediaAssetsService {
  private readonly logger = new Logger(MediaAssetsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(MEDIA_STORE) private readonly store: MediaStore,
    @Inject(MEDIA_CONFIG) private readonly config: MediaConfig,
    @Inject(MALWARE_SCANNER) private readonly scanner: MalwareScanner,
    // The isolated media-processor container on staging/production; in-process
    // in development (and in unit tests that do not pass one).
    @Optional() @Inject(IMAGE_PROCESSOR) private readonly processor: ImageProcessor = new LocalImageProcessor(),
    @Optional() @Inject(MEDIA_URL_SIGNER) private readonly signer?: MediaUrlSigner,
    // Who uploaded, which upload was rejected and why, who deleted it: the
    // trail an investigation needs. Optional only for unit tests.
    @Optional() private readonly audit?: AuditService,
    // Backup boundary (libs/storage/quarantine.ts): no file deletion while a backup runs.
    @Optional() @Inject(REDIS_CLIENT) private readonly redis?: Redis,
  ) {}

  // ---------------------------------------------------------------- upload

  /**
   * Accepts an image into quarantine (encrypted) and queues it. Nothing is
   * decoded here: decoding, the malware scan and re-encoding happen in the
   * worker, so a hostile image never runs through the image library inside a
   * user's request.
   */
  async upload(
    userId: string,
    file: IncomingImage | undefined,
    fields: { purpose?: unknown; crop?: unknown; altText?: unknown },
  ): Promise<MediaAssetView> {
    if (!file) throw new BadRequestException(MEDIA_MESSAGES.NO_FILE);
    const purpose = fields.purpose as ImagePurpose;
    if (typeof purpose !== 'string' || !IMAGE_PURPOSES.includes(purpose)) {
      throw new BadRequestException(MEDIA_MESSAGES.BAD_PURPOSE);
    }
    if (file.size <= 0 || file.size > IMAGE_RULES.MAX_BYTES) {
      throw new HttpException(MEDIA_MESSAGES.TOO_LARGE, HttpStatus.PAYLOAD_TOO_LARGE);
    }
    let crop;
    try {
      crop = parseCrop(fields.crop);
    } catch {
      throw new BadRequestException(MEDIA_MESSAGES.BAD_CROP);
    }
    const altText = cleanAlt(fields.altText);

    const content = await readFile(file.path);
    if (!sniffImageType(content.subarray(0, 16))) throw new UnsupportedMediaTypeException(MEDIA_MESSAGES.UNSUPPORTED);

    const pending = await this.prisma.mediaAsset.count({
      where: { ownerUserId: userId, status: 'pending' },
    });
    if (pending >= MAX_PENDING_PER_USER) {
      throw new HttpException(MEDIA_MESSAGES.TOO_MANY_PENDING, HttpStatus.TOO_MANY_REQUESTS);
    }

    const id = randomUUID();
    try {
      await this.store.assertRoomForUpload();
      await this.store.put(quarantinePath(id), content);
    } catch (error) {
      if (error instanceof MediaStoreFullError) {
        this.logger.error(`media.upload.refused disk_full ${error.message}`);
        throw new HttpException(MEDIA_MESSAGES.STORAGE_FULL, HttpStatus.INSUFFICIENT_STORAGE);
      }
      if (error instanceof KeyProviderUnavailableError) {
        this.logger.error(`media.upload.refused keys_unavailable`);
        throw new ServiceUnavailableException(MEDIA_MESSAGES.UNAVAILABLE);
      }
      throw error;
    }

    try {
      const row = await this.prisma.mediaAsset.create({
        data: {
          id,
          ownerUserId: userId,
          purpose,
          sourceBytes: content.length,
          altText,
          ...(crop ? { crop: crop as unknown as Prisma.InputJsonValue } : {}),
        },
      });
      this.logger.log(`media.upload.queued purpose=${purpose} bytes=${content.length}`);
      await this.audit?.logAction({
        actorId: userId, actorType: 'user', action: 'media_upload', entityType: 'media_asset', entityId: id,
        newValue: { purpose, bytes: content.length },
      });
      return this.view(row);
    } catch (error) {
      await this.store.remove(quarantinePath(id)).catch(() => undefined);
      throw error;
    }
  }

  // ---------------------------------------------------------------- owner reads/edits

  async get(userId: string, id: string): Promise<MediaAssetView> {
    return this.view(await this.ownRow(userId, id));
  }

  async setAltText(userId: string, id: string, altText: unknown): Promise<MediaAssetView> {
    await this.ownRow(userId, id);
    const row = await this.prisma.mediaAsset.update({ where: { id }, data: { altText: cleanAlt(altText) } });
    return this.view(row);
  }

  /** Marks the image deleted; the worker removes its files. */
  async remove(userId: string, id: string): Promise<void> {
    await this.ownRow(userId, id);
    await this.prisma.mediaAsset.update({ where: { id }, data: { status: 'deleted', deletedAt: new Date() } });
    await this.audit?.logAction({
      actorId: userId, actorType: 'user', action: 'media_delete', entityType: 'media_asset', entityId: id,
    });
  }

  /**
   * For features that store an image URL (profile photo, cover, logo): checks
   * that the URL is one of this person's ready images of the right purpose.
   * Returns the asset id, or null when the URL is not a media-host URL.
   */
  async resolveOwnedUrl(userId: string, url: string, purposes: readonly ImagePurpose[]): Promise<string | null> {
    const id = this.assetIdFromUrl(url);
    if (!id) return null;
    const row = await this.prisma.mediaAsset.findUnique({ where: { id } });
    if (
      !row ||
      row.ownerUserId !== userId ||
      row.status !== 'ready' ||
      !purposes.includes(row.purpose as ImagePurpose)
    ) {
      throw new BadRequestException(MEDIA_MESSAGES.NOT_FOUND);
    }
    return id;
  }

  /** The asset id inside a URL on our media host, or null. */
  assetIdFromUrl(url: string): string | null {
    const base = this.config.publicBaseUrl.replace(/\/+$/, '');
    if (!url.startsWith(`${base}/`)) return null;
    return parsePublicImagePath(url.slice(base.length + 1).split('?')[0])?.id ?? null;
  }


  /**
   * When a profile photo, cover or logo is replaced or cleared, the image it
   * pointed to is released (if it is one of ours and nothing else uses it is
   * the caller's concern: these fields are one-to-one with their asset).
   */
  async releaseUrl(userId: string | null, url: string | null | undefined): Promise<void> {
    if (!url) return;
    const id = this.assetIdFromUrl(url);
    if (!id) return;
    await this.prisma.mediaAsset.updateMany({
      where: { id, ...(userId ? { ownerUserId: userId } : {}), status: { not: 'deleted' } },
      data: { status: 'deleted', deletedAt: new Date() },
    });
  }

  /**
   * The one rule for every stored image field (profile photo and cover,
   * organisation/institution logo and cover). A new value is accepted when it
   * is:
   *  - null or a built-in preset (the caller decides which presets exist),
   *  - exactly the value already stored (a screen re-saving what it loaded,
   *    including an old base64 value or a Google photo link), or
   *  - one of this person's ready images of an allowed purpose.
   * Anything else - a new base64 image, an outside link - is refused, so no
   * new image bytes reach the database and no outside URL is ever shown.
   * When the value changes, the image it replaces is released for the purge.
   * `anyOwner`: organisation images can be replaced by any admin, not only
   * the one who uploaded the old one (the caller has checked admin rights).
   */
  async acceptImageField(
    userId: string,
    incoming: string | null | undefined,
    current: string | null | undefined,
    purposes: readonly ImagePurpose[],
    options: { anyOwner?: boolean } = {},
  ): Promise<string | null | undefined> {
    // A screen sends back the signed link it was given; only the plain link
    // is ever stored (signatures expire).
    const next = typeof incoming === 'string' && this.signer ? this.signer.canonical(incoming) : incoming;
    if (next === undefined || next === current) return next;
    if (next !== null && !next.startsWith('preset:')) {
      if (!(await this.resolveOwnedUrl(userId, next, purposes))) {
        throw new BadRequestException(MEDIA_MESSAGES.UPLOAD_AGAIN);
      }
    }
    await this.releaseUrl(options.anyOwner ? null : userId, current);
    return next;
  }

  private async ownRow(userId: string, id: string): Promise<AssetRow> {
    const row = await this.prisma.mediaAsset.findUnique({ where: { id } });
    if (!row || row.ownerUserId !== userId || row.status === 'deleted') {
      throw new NotFoundException(MEDIA_MESSAGES.NOT_FOUND);
    }
    return row;
  }

  view(row: AssetRow): MediaAssetView {
    const purpose = row.purpose as ImagePurpose;
    const urls: Record<string, string> = {};
    if (row.status === 'ready') {
      for (const width of row.widths) {
        urls[String(width)] = publicVariantUrl(this.config.publicBaseUrl, purpose, row.id, row.version, width);
      }
    }
    const widths = [...row.widths].sort((a, b) => a - b);
    const primary = widths.filter((w) => w <= PRIMARY_WIDTH[purpose]).pop() ?? widths[0];
    return {
      id: row.id,
      purpose,
      status: row.status === 'deleted' ? 'rejected' : (row.status as MediaAssetView['status']),
      width: row.width,
      height: row.height,
      altText: row.altText,
      urls,
      url: row.status === 'ready' && primary !== undefined ? urls[String(primary)] : null,
      rejectReason: row.rejectReason,
      message: row.rejectReason ? (REJECT_MESSAGES[row.rejectReason] ?? null) : null,
    };
  }

  // ---------------------------------------------------------------- worker

  /**
   * Claims up to WORKER_BATCH pending images (lease + SKIP LOCKED, so several
   * API instances can run the worker at once) and processes them.
   */
  async drain(): Promise<number> {
    const claimed = await this.prisma.$queryRaw<Array<{ id: string; purpose: string; crop: unknown; version: number; attempts: number; created_at: Date }>>`
      UPDATE media_assets
         SET locked_until = now() + interval '2 minutes', attempts = attempts + 1
       WHERE id IN (
         SELECT id FROM media_assets
          WHERE status IN ('pending', 'stalled') AND (locked_until IS NULL OR locked_until < now())
          ORDER BY created_at
          LIMIT ${WORKER_BATCH}
          FOR UPDATE SKIP LOCKED)
      RETURNING id, purpose, crop, version, attempts, created_at`;
    for (const job of claimed) await this.processOne(job);
    return claimed.length;
  }

  private async processOne(job: { id: string; purpose: string; crop: unknown; version: number; attempts: number; created_at: Date }): Promise<void> {
    const purpose = job.purpose as ImagePurpose;
    let raw: Buffer;
    try {
      raw = await this.store.readBuffer(quarantinePath(job.id));
    } catch (error) {
      this.logger.warn(`media.process.no_source id=${job.id} reason=${(error as Error).name}`);
      return this.finishRejected(job.id, 'processing_failed');
    }

    // SHA-256 of the exact upload, before anything changes it: the raw file is
    // deleted after processing, so this is the only lasting trace of it.
    const sourceSha256 = sha256Hex(raw);
    const scanned = await scanWithEvidence(this.scanner, Readable.from([raw])).catch(
      () => ({ verdict: 'unavailable' as const, detection: null, engine: null }),
    );
    const verdict = scanned.verdict;
    if (verdict === 'infected') {
      // Keep the raw upload as evidence BEFORE marking the row: if the copy
      // fails, the row stays pending (never served) and the next pass retries.
      const kept = await this.keepInfected(job.id, raw, sourceSha256);
      if (!kept) {
        await this.release(job.id);
        return;
      }
      return this.finishRejected(job.id, 'infected', {
        sourceSha256,
        evidence: { detection: scanned.detection, engine: scanned.engine },
      });
    }
    if (verdict !== 'clean') {
      // The scanner being down is not a bad image. Keep the raw upload and
      // retry with backoff; after three days mark it stalled, never rejected.
      if (Date.now() - job.created_at.getTime() >= STALL_AFTER_MS) {
        await this.markStalled(job.id);
        return;
      }
      await this.release(job.id);
      return;
    }

    try {
      const crop = parseCrop(job.crop);
      const image = await this.processor.process(raw, purpose, crop);
      await this.store.put(privateMasterPath(purpose, job.id), image.master);
      for (const variant of image.variants) {
        await this.store.put(publicVariantPath(purpose, job.id, job.version, variant.width), variant.content);
      }
      const updated = await this.prisma.mediaAsset.updateMany({
        where: { id: job.id, status: { in: ['pending', 'stalled'] } },
        data: {
          status: 'ready',
          width: image.width,
          height: image.height,
          widths: image.variants.map((v) => v.width),
          processedAt: new Date(),
          lockedUntil: null,
          sourceSha256,
          sourceSha256Status: 'computed',
          masterSha256: sha256Hex(image.master),
        },
      });
      await this.store.remove(quarantinePath(job.id));
      // Deleted while it was being processed: the purge removes the new files.
      if (updated.count === 0) this.logger.log(`media.process.superseded id=${job.id}`);
      else this.logger.log(`media.process.ready purpose=${purpose} variants=${image.variants.length}`);
    } catch (error) {
      if (error instanceof ImageRejectedError) return this.finishRejected(job.id, error.reason);
      if (error instanceof ImageProcessorUnavailableError) {
        // The processor container is down or restarting: wait for it, like
        // an unavailable scanner, instead of burning processing attempts.
        this.logger.warn(`media.process.processor_unavailable id=${job.id}`);
        if (Date.now() - job.created_at.getTime() >= STALL_AFTER_MS) {
          await this.markStalled(job.id);
          return;
        }
        await this.release(job.id);
        return;
      }
      this.logger.warn(`media.process.failed id=${job.id} reason=${(error as Error).message.slice(0, 80)}`);
      if (job.attempts >= MAX_PROCESSING_ATTEMPTS) return this.finishRejected(job.id, 'processing_failed');
      await this.release(job.id);
    }
  }

  private async release(id: string): Promise<void> {
    // Retry after the lease, with a little back-off.
    await this.prisma.$executeRaw`
      UPDATE media_assets SET locked_until = now() + interval '1 minute' WHERE id = ${id}::uuid AND status IN ('pending', 'stalled')`;
  }

  /** Scanner unreachable for three days: keep the raw file, let a later scan finish it. */
  private async markStalled(id: string): Promise<void> {
    const { count } = await this.prisma.mediaAsset.updateMany({
      where: { id, status: { in: ['pending', 'stalled'] } },
      data: { status: 'stalled', lockedUntil: null, processedAt: new Date() },
    });
    if (count > 0) this.logger.warn(`media.process.stalled id=${id}`);
  }

  /**
   * Writes the infected raw upload to the private infected hold and reads it
   * back to check its SHA-256. False if that failed (the caller retries).
   */
  private async keepInfected(id: string, raw: Buffer, sha256: string): Promise<boolean> {
    try {
      await this.store.put(infectedImagePath(id), raw);
      if (sha256Hex(await this.store.readBuffer(infectedImagePath(id))) !== sha256) throw new Error('checksum mismatch');
      return true;
    } catch (error) {
      this.logger.error(`media.process.infected_keep_failed id=${id} reason=${(error as Error).message.slice(0, 80)}`);
      return false;
    }
  }

  private async finishRejected(
    id: string,
    reason: string,
    proof: { sourceSha256?: string; evidence?: ScanEvidence } = {},
  ): Promise<void> {
    // The raw upload leaves quarantine whatever the outcome; an infected one
    // was copied to the infected hold first (keepInfected).
    await this.store.remove(quarantinePath(id)).catch(() => undefined);
    const now = new Date();
    const { count } = await this.prisma.mediaAsset.updateMany({
      where: { id, status: { in: ['pending', 'stalled'] } },
      data: {
        status: 'rejected',
        rejectReason: reason,
        processedAt: now,
        lockedUntil: null,
        ...(proof.sourceSha256 ? { sourceSha256: proof.sourceSha256, sourceSha256Status: 'computed' } : {}),
        ...(reason === 'infected'
          ? {
              scanEngine: proof.evidence?.engine?.slice(0, 80) ?? null,
              scanDetection: proof.evidence?.detection?.slice(0, 128) ?? null,
              quarantinedUntil: infectedHoldUntil(now),
            }
          : {}),
      },
    });
    this.logger.warn(`media.process.rejected reason=${reason}`);
    if (count > 0 && this.audit) {
      const row = await this.prisma.mediaAsset.findUnique({ where: { id }, select: { ownerUserId: true, purpose: true } });
      await this.audit.logAction({
        actorId: row?.ownerUserId ?? undefined, actorType: 'system', action: 'media_rejected', entityType: 'media_asset',
        entityId: id,
        newValue: {
          reason,
          purpose: row?.purpose,
          ...(reason === 'infected'
            ? { sha256: proof.sourceSha256 ?? null, detection: proof.evidence?.detection ?? null, engine: proof.evidence?.engine ?? null }
            : {}),
        },
      });
    }
  }

  /**
   * Removes the files of deleted images and of images whose owner's account
   * was deleted, then the rows. Also clears rejected rows after a day.
   */
  async purge(): Promise<number> {
    // Backup boundary: no file is deleted while infra/server/i2hub-backup runs.
    if (await backupActive(this.redis)) return 0;
    // Post pictures no live post uses (never attached, taken off, or the post
    // was deleted) are released after a day, so a half-written draft does not
    // lose a picture the person is still placing.
    await this.prisma.$executeRaw`
      UPDATE media_assets m SET status = 'deleted', deleted_at = now()
       WHERE m.id IN (
         SELECT a.id FROM media_assets a
          WHERE a.purpose = 'post-image' AND a.status = 'ready'
            AND a.processed_at < now() - interval '1 day'
            AND NOT EXISTS (
              SELECT 1 FROM post_images pi JOIN posts p ON p.id = pi.post_id
               WHERE pi.asset_id = a.id AND p.deleted_at IS NULL)
          ORDER BY a.processed_at
          LIMIT ${PURGE_BATCH})`;
    const rows = await this.prisma.$queryRaw<Array<{ id: string; purpose: string }>>`
      SELECT id, purpose FROM media_assets
       WHERE (status = 'deleted' OR owner_user_id IS NULL
          OR (status = 'rejected' AND reject_reason IS DISTINCT FROM 'infected' AND processed_at < now() - interval '1 day')
          -- Infected: kept 60 days as evidence, never while on hold.
          OR (status = 'rejected' AND reject_reason = 'infected' AND NOT investigation_hold
              AND COALESCE(quarantined_until, processed_at + interval '60 days') <= now())
          OR (status = 'stalled' AND processed_at < now() - interval '30 days'))
         -- never under the worker's hands: it would write files after the purge
         AND (locked_until IS NULL OR locked_until < now())
       ORDER BY created_at
       LIMIT ${PURGE_BATCH}`;
    for (const row of rows) {
      await this.store.remove(quarantinePath(row.id));
      await this.store.remove(infectedImagePath(row.id));
      await this.store.remove(privateMasterPath(row.purpose as ImagePurpose, row.id));
      await this.store.removeDirectory(publicVariantPrefix(row.purpose as ImagePurpose, row.id));
      await this.prisma.mediaAsset.deleteMany({ where: { id: row.id } });
    }
    if (rows.length) this.logger.log(`media.purge.removed count=${rows.length}`);
    return rows.length;
  }

  /** Quarantine files with no pending row (a crash between write and insert). */
  async sweepQuarantine(now = Date.now()): Promise<number> {
    if (await backupActive(this.redis)) return 0;
    const stale = (await this.store.backend.listQuarantine()).filter(
      (entry) => now - entry.modifiedAt.getTime() > STALE_QUARANTINE_MS,
    );
    if (!stale.length) return 0;
    const live = await this.prisma.mediaAsset.findMany({
      // Stalled images keep their raw upload too: a later scan can still finish them.
      where: { id: { in: stale.slice(0, 500).map((e) => e.id) }, status: { in: ['pending', 'stalled'] } },
      select: { id: true },
    });
    const keep = new Set(live.map((r) => r.id));
    let removed = 0;
    for (const entry of stale.slice(0, 500)) {
      if (keep.has(entry.id)) continue;
      await this.store.remove(quarantinePath(entry.id));
      removed += 1;
    }
    return removed;
  }
}
