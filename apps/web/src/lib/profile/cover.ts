import type { CSSProperties } from 'react';

import { AVATAR_ERRORS, loadImage, validateAvatarFile } from '@/lib/image/avatar';

/**
 * The picture across the top of a person's profile card. It is one of the
 * built-in covers (saved as "preset:<id>") or a small image the browser has
 * already cropped and shrunk (saved as a data URL, like the profile photo).
 * Nothing is ever fetched from another site.
 */

export interface CoverPreset {
  id: string;
  label: string;
  /** A CSS background value. */
  css: string;
}

/** What a person gets until they pick something else. */
export const DEFAULT_COVER_CSS = 'linear-gradient(90deg, #1E1B4B 0%, #4f46e5 50%, #0F172A 100%)';

export const COVER_PRESETS: readonly CoverPreset[] = [
  { id: 'indigo', label: 'Indigo night', css: DEFAULT_COVER_CSS },
  { id: 'saffron', label: 'Saffron dawn', css: 'linear-gradient(120deg, #7c2d12 0%, #c2410c 45%, #FF9933 100%)' },
  { id: 'forest', label: 'India green', css: 'linear-gradient(120deg, #064e3b 0%, #128807 55%, #65a30d 100%)' },
  { id: 'ocean', label: 'Ocean', css: 'linear-gradient(120deg, #0c4a6e 0%, #0284c7 55%, #22d3ee 100%)' },
  { id: 'plum', label: 'Plum', css: 'linear-gradient(120deg, #3b0764 0%, #7c3aed 55%, #db2777 100%)' },
  { id: 'slate', label: 'Slate', css: 'linear-gradient(120deg, #0F172A 0%, #334155 55%, #64748b 100%)' },
  { id: 'tricolour', label: 'Tricolour', css: 'linear-gradient(180deg, #FF9933 0 34%, #ffffff 34% 66%, #128807 66% 100%)' },
];

const IMAGE_COVER = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

/** The CSS for a saved cover value; anything unknown or unsafe falls back to the default. */
export function coverStyle(value: string | null | undefined): CSSProperties {
  if (value && value.startsWith('preset:')) {
    const preset = COVER_PRESETS.find((p) => `preset:${p.id}` === value);
    if (preset) return { background: preset.css };
  }
  if (value && IMAGE_COVER.test(value)) {
    return { backgroundImage: `url("${value}")`, backgroundSize: 'cover', backgroundPosition: 'center' };
  }
  return { background: DEFAULT_COVER_CSS };
}

/** Which preset id a saved value is ("indigo" for the default), or null for an uploaded image. */
export function presetIdOf(value: string | null | undefined): string | null {
  if (!value) return 'indigo';
  if (value.startsWith('preset:')) {
    const id = value.slice('preset:'.length);
    return COVER_PRESETS.some((p) => p.id === id) ? id : 'indigo';
  }
  return null;
}

export const COVER_WIDTH = 1200;
export const COVER_HEIGHT = 300;
/** What the picker tells people to aim for. The cover box on every screen has this 4:1 shape. */
export const COVER_RECOMMENDED = `${COVER_WIDTH} × ${COVER_HEIGHT} px (4:1)`;
/** Under the server's 250,000-character cap, with room to spare. */
export const COVER_MAX_CHARS = 220_000;

/**
 * Where the whole picture goes inside the 4:1 cover: as large as it can be without
 * being cut, centred. A picture that is not 4:1 leaves bands at the sides or top and
 * bottom; those are filled with a soft blur of the same picture (see fitCover).
 */
export function fitWithin(width: number, height: number) {
  const ratio = COVER_WIDTH / COVER_HEIGHT;
  if (width / height > ratio) {
    const dh = Math.round(COVER_WIDTH * (height / width));
    return { dx: 0, dy: Math.round((COVER_HEIGHT - dh) / 2), dw: COVER_WIDTH, dh };
  }
  const dw = Math.round(COVER_HEIGHT * (width / height));
  return { dx: Math.round((COVER_WIDTH - dw) / 2), dy: 0, dw, dh: COVER_HEIGHT };
}

/**
 * Shrinks a chosen picture into the 1200 x 300 cover and returns a small JPEG data URL.
 * Nothing is cropped: the whole picture is kept. Any left-over space is a blurred, enlarged
 * copy of the picture, so there are no hard empty bars.
 */
export async function fitCover(file: File): Promise<string> {
  const problem = validateAvatarFile(file);
  if (problem) throw new Error(problem);

  const image = await loadImage(file);
  const { naturalWidth: width, naturalHeight: height } = image;
  const { dx, dy, dw, dh } = fitWithin(width, height);

  const canvas = document.createElement('canvas');
  canvas.width = COVER_WIDTH;
  canvas.height = COVER_HEIGHT;
  const context = canvas.getContext('2d');
  if (!context) throw new Error(AVATAR_ERRORS.read);

  context.fillStyle = '#1E1B4B';
  context.fillRect(0, 0, COVER_WIDTH, COVER_HEIGHT);
  if (dw < COVER_WIDTH || dh < COVER_HEIGHT) {
    // The blur backdrop: the same picture, enlarged to fill the cover, softened.
    const scale = Math.max(COVER_WIDTH / width, COVER_HEIGHT / height);
    const bw = width * scale;
    const bh = height * scale;
    if ('filter' in context) context.filter = 'blur(24px) brightness(0.85)';
    context.drawImage(image, (COVER_WIDTH - bw) / 2, (COVER_HEIGHT - bh) / 2, bw, bh);
    if ('filter' in context) context.filter = 'none';
  }
  context.drawImage(image, 0, 0, width, height, dx, dy, dw, dh);

  for (const quality of [0.85, 0.72, 0.6, 0.48, 0.38]) {
    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    if (dataUrl.length <= COVER_MAX_CHARS) return dataUrl;
  }
  throw new Error(AVATAR_ERRORS.tooBig);
}
