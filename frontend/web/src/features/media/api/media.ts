/**
 * Image uploads (profile photo, cover, logos, post images).
 *
 * The browser sends the original file plus the crop rectangle the person chose;
 * the server checks the file, scans it, applies the crop and makes the display
 * sizes. Upload returns at once with status "pending"; `uploadImage` waits
 * until the image is ready (usually a second or two) and returns its URLs.
 */

import { API_BASE_URL } from '../../../shared/api-client/client';

export const IMAGE_MAX_BYTES = 20 * 1024 * 1024;
export const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp';
export const ALT_TEXT_MAX = 250;

export type ImagePurpose = 'avatar' | 'cover' | 'org-logo' | 'org-cover' | 'inst-logo' | 'inst-cover' | 'post-image';

/** Pixels of the upright image (as the person sees it). */
export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MediaImage {
  id: string;
  purpose: ImagePurpose;
  status: 'pending' | 'ready' | 'rejected';
  width: number | null;
  height: number | null;
  altText: string | null;
  /** Display sizes by width ("160", "480", ...), only when ready. */
  urls: Record<string, string>;
  /** The URL to save as the profile photo, cover or logo. */
  url: string | null;
  message: string | null;
}

export class MediaError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = 'MediaError';
    this.status = status;
  }
}

async function call(path: string, init: RequestInit): Promise<MediaImage> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { ...init, credentials: 'include' });
  } catch {
    throw new MediaError('Cannot reach the server. Check your connection.');
  }
  const data = (await response.json().catch(() => null)) as { image?: MediaImage; message?: unknown } | null;
  if (!response.ok || !data?.image) {
    const message = typeof data?.message === 'string' ? data.message : 'The image could not be uploaded. Please try again.';
    throw new MediaError(message, response.status);
  }
  return data.image;
}

/** Checks done before sending, so a person hears about a wrong file at once. */
export function checkImageFile(file: File): string | null {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return 'Use a JPEG, PNG or WebP image.';
  if (file.size > IMAGE_MAX_BYTES) return 'Images can be at most 20 MB.';
  return null;
}

export function startImageUpload(
  file: File,
  purpose: ImagePurpose,
  options: { crop?: CropRect | null; altText?: string } = {},
): Promise<MediaImage> {
  const form = new FormData();
  form.append('purpose', purpose);
  if (options.crop) form.append('crop', JSON.stringify(options.crop));
  if (options.altText) form.append('altText', options.altText);
  // The file goes last: the server reads the fields before the file arrives.
  form.append('file', file);
  return call('/api/media/images', { method: 'POST', body: form });
}

export function getImage(id: string): Promise<MediaImage> {
  return call(`/api/media/images/${encodeURIComponent(id)}`, { method: 'GET' });
}

export function setImageAltText(id: string, altText: string): Promise<MediaImage> {
  return call(`/api/media/images/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ altText }),
  });
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Uploads and waits until the image is ready. Throws MediaError with the
 * server's plain-language reason when the image is refused, or when it is not
 * ready within `timeoutMs`.
 */
export async function uploadImage(
  file: File,
  purpose: ImagePurpose,
  options: { crop?: CropRect | null; altText?: string; timeoutMs?: number } = {},
): Promise<MediaImage> {
  const local = checkImageFile(file);
  if (local) throw new MediaError(local);
  let image = await startImageUpload(file, purpose, options);
  const deadline = Date.now() + (options.timeoutMs ?? 30_000);
  let delay = 500;
  while (image.status === 'pending') {
    if (Date.now() > deadline) throw new MediaError('The image is taking longer than usual. Please try again.');
    await sleep(delay);
    delay = Math.min(delay * 1.5, 2_000);
    image = await getImage(image.id);
  }
  if (image.status === 'rejected') throw new MediaError(image.message ?? 'This image could not be used.');
  return image;
}
