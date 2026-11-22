/**
 * A post's pictures (at most 5): order, captions and alt text. The pictures are
 * uploaded first with uploadImage(file, 'post-image') (lib/api/media.ts), which
 * scans, re-encodes and strips location data on the server.
 */
import { API_BASE_URL } from '@/shared/api-client/client';
import { MediaError } from '@/features/media/api/media';

export const POST_IMAGES_MAX = 5;
export const POST_IMAGE_CAPTION_MAX = 200;

export interface PostImageItem {
  assetId: string;
  url: string;
  caption: string | null;
  altText: string | null;
}

async function call(path: string, init: RequestInit): Promise<PostImageItem[]> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { ...init, credentials: 'include' });
  } catch {
    throw new MediaError('Cannot reach the server. Check your connection.');
  }
  const data = (await response.json().catch(() => null)) as { images?: PostImageItem[]; message?: unknown } | null;
  if (!response.ok || !Array.isArray(data?.images)) {
    throw new MediaError(typeof data?.message === 'string' ? data.message : 'The pictures could not be saved.', response.status);
  }
  return data.images.map((i) => ({ assetId: i.assetId, url: i.url, caption: i.caption ?? null, altText: i.altText ?? null }));
}

export function getPostImages(postId: string): Promise<PostImageItem[]> {
  return call(`/api/posts/${encodeURIComponent(postId)}/images`, { method: 'GET' });
}

export function savePostImages(
  postId: string,
  images: Array<{ assetId: string; caption: string | null; altText: string | null }>,
): Promise<PostImageItem[]> {
  return call(`/api/posts/${encodeURIComponent(postId)}/images`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ images }),
  });
}
