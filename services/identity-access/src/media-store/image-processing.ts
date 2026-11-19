import sharp from './sharp';
import type { Metadata, OutputInfo } from 'sharp';

import { type ImagePurpose, VARIANT_WIDTHS } from './media-layout';

/**
 * Image rules (Document 1 §6.2, approved 18 Nov 2026):
 *  - JPEG, PNG, WebP only (checked by content, never by name or declared type)
 *  - at most 20 MB and 40 megapixels
 *  - no animation
 *  - the server re-encodes everything: EXIF/GPS and every other metadata block
 *    is dropped, orientation is applied to the pixels
 *  - an optional crop rectangle chosen by the user, applied by the server
 *  - a private master of at most 4096 px on the long side, plus display sizes
 *  - the raw upload is never kept
 */
export const IMAGE_RULES = {
  MAX_BYTES: 20 * 1024 * 1024,
  MAX_PIXELS: 40_000_000,
  MIN_SIDE: 64,
  MASTER_MAX_SIDE: 4096,
  MASTER_QUALITY: 90,
  VARIANT_QUALITY: 80,
  ALT_MAX: 250,
} as const;

export type ImageRejectReason =
  | 'too_large'
  | 'unsupported_type'
  | 'unreadable'
  | 'too_many_pixels'
  | 'too_small'
  | 'animated'
  | 'bad_crop';

export class ImageRejectedError extends Error {
  constructor(readonly reason: ImageRejectReason) {
    super(`Image rejected: ${reason}`);
    this.name = 'ImageRejectedError';
  }
}

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ProcessedImage {
  master: Buffer;
  width: number;
  height: number;
  variants: Array<{ width: number; content: Buffer }>;
}

type SniffedType = 'jpeg' | 'png' | 'webp';

/** Magic bytes only. A ".jpg" that is really a PDF or an SVG is refused here. */
export function sniffImageType(head: Buffer): SniffedType | null {
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'jpeg';
  if (head.length >= 8 && head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'png';
  }
  if (head.length >= 12 && head.toString('ascii', 0, 4) === 'RIFF' && head.toString('ascii', 8, 12) === 'WEBP') {
    return 'webp';
  }
  return null;
}

/**
 * Parses a crop rectangle in pixels of the image as the user sees it
 * (orientation already applied). Returns null for "no crop".
 */
export function parseCrop(value: unknown): CropRect | null {
  if (value === undefined || value === null || value === '') return null;
  let candidate: unknown = value;
  if (typeof value === 'string') {
    if (value.length > 200) throw new ImageRejectedError('bad_crop');
    try {
      candidate = JSON.parse(value);
    } catch {
      throw new ImageRejectedError('bad_crop');
    }
  }
  const rect = candidate as Record<string, unknown>;
  const fields = ['x', 'y', 'width', 'height'] as const;
  if (typeof rect !== 'object' || rect === null) throw new ImageRejectedError('bad_crop');
  const out = {} as CropRect;
  for (const field of fields) {
    const n = rect[field];
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > 100_000) throw new ImageRejectedError('bad_crop');
    out[field] = n;
  }
  if (out.width < 1 || out.height < 1) throw new ImageRejectedError('bad_crop');
  return out;
}

let configured = false;
function configureSharp(): void {
  if (configured) return;
  configured = true;
  // Small VMs: one libvips thread per image and no shared pixel cache, so a
  // burst of uploads cannot take all the memory the API needs.
  sharp.concurrency(1);
  sharp.cache(false);
}

/**
 * Re-encodes an upload into a clean master and the purpose's display sizes.
 * Throws ImageRejectedError for anything that breaks the rules; any other
 * error is an infrastructure failure the caller may retry.
 */
export async function processImage(input: Buffer, purpose: ImagePurpose, crop: CropRect | null): Promise<ProcessedImage> {
  configureSharp();
  if (input.length > IMAGE_RULES.MAX_BYTES) throw new ImageRejectedError('too_large');
  const sniffed = sniffImageType(input.subarray(0, 16));
  if (!sniffed) throw new ImageRejectedError('unsupported_type');

  const open = () =>
    sharp(input, { limitInputPixels: IMAGE_RULES.MAX_PIXELS, failOn: 'error', animated: false, sequentialRead: true });

  let meta: Metadata;
  try {
    meta = await open().metadata();
  } catch (error) {
    const message = (error as Error).message ?? '';
    if (/pixel limit/i.test(message)) throw new ImageRejectedError('too_many_pixels');
    throw new ImageRejectedError('unreadable');
  }
  if (meta.format !== sniffed) throw new ImageRejectedError('unsupported_type');
  if ((meta.pages ?? 1) > 1) throw new ImageRejectedError('animated');
  if (!meta.width || !meta.height) throw new ImageRejectedError('unreadable');
  if (meta.width * meta.height > IMAGE_RULES.MAX_PIXELS) throw new ImageRejectedError('too_many_pixels');

  // Size as the user sees it: EXIF orientations 5-8 swap width and height.
  const rotated = (meta.orientation ?? 1) >= 5;
  const shownWidth = rotated ? meta.height : meta.width;
  const shownHeight = rotated ? meta.width : meta.height;

  if (crop && (crop.x + crop.width > shownWidth || crop.y + crop.height > shownHeight)) {
    throw new ImageRejectedError('bad_crop');
  }
  const finalWidth = crop ? crop.width : shownWidth;
  const finalHeight = crop ? crop.height : shownHeight;
  if (finalWidth < IMAGE_RULES.MIN_SIDE || finalHeight < IMAGE_RULES.MIN_SIDE) throw new ImageRejectedError('too_small');

  let master: Buffer;
  let info: OutputInfo;
  try {
    let pipeline = open().rotate(); // applies EXIF orientation to the pixels
    if (crop) pipeline = pipeline.extract({ left: crop.x, top: crop.y, width: crop.width, height: crop.height });
    // No withMetadata(): sharp drops EXIF, GPS, XMP and ICC-embedded comments.
    ({ data: master, info } = await pipeline
      .resize({
        width: IMAGE_RULES.MASTER_MAX_SIDE,
        height: IMAGE_RULES.MASTER_MAX_SIDE,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .toColourspace('srgb')
      .webp({ quality: IMAGE_RULES.MASTER_QUALITY })
      .toBuffer({ resolveWithObject: true }));
  } catch (error) {
    if (error instanceof ImageRejectedError) throw error;
    throw new ImageRejectedError('unreadable');
  }

  // Display sizes come from the clean master, never from the raw upload again.
  const variants: ProcessedImage['variants'] = [];
  const widths = VARIANT_WIDTHS[purpose];
  for (const width of widths) {
    if (width > info.width && variants.length > 0) continue; // never enlarge
    const content = await sharp(master)
      .resize({ width: Math.min(width, info.width), withoutEnlargement: true })
      .webp({ quality: IMAGE_RULES.VARIANT_QUALITY })
      .toBuffer();
    variants.push({ width, content });
  }

  return { master, width: info.width, height: info.height, variants };
}
