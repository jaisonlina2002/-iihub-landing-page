import { type ImagePurpose, uploadImage } from '@/features/media/api/media';

/**
 * Profile-picture and logo helpers. The browser centre-crops the chosen photo
 * to a square and shrinks it; the result is uploaded as a file to the media
 * service (never stored as a base64 string), which checks, scans and
 * re-encodes it on the server.
 */

export const AVATAR_SIZE = 512;
export type AvatarPurpose = Extract<ImagePurpose, 'avatar' | 'org-logo' | 'inst-logo'>;
export const AVATAR_MAX_FILE_BYTES = 8 * 1024 * 1024;
export const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

export const AVATAR_ERRORS = {
  type: 'Choose a JPG, PNG or WebP image.',
  size: 'That file is too large. Choose an image under 8 MB.',
  read: 'We could not read that image. Try a different one.',
} as const;

/** Returns an error message, or null when the file can be used. */
export function validateAvatarFile(file: {
  type: string;
  size: number;
}): string | null {
  if (!(AVATAR_TYPES as readonly string[]).includes(file.type)) {
    return AVATAR_ERRORS.type;
  }
  if (file.size > AVATAR_MAX_FILE_BYTES) return AVATAR_ERRORS.size;
  return null;
}

/** The centred square to cut out of a width x height picture. */
export function squareCrop(width: number, height: number) {
  const side = Math.min(width, height);
  return {
    sx: Math.floor((width - side) / 2),
    sy: Math.floor((height - side) / 2),
    side,
  };
}

export function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(AVATAR_ERRORS.read));
    };
    image.src = url;
  });
}

/**
 * Crops to a centred square, shrinks to 512px and uploads it through the media
 * service, which scans it, re-encodes it, strips its metadata and makes the
 * display sizes. Resolves to the image's URL on the media host - the value to
 * save as the profile photo or logo. Rejects with a message that is safe to
 * show to the person.
 */
export async function fitAvatar(file: File, purpose: AvatarPurpose = 'avatar'): Promise<string> {
  const problem = validateAvatarFile(file);
  if (problem) throw new Error(problem);

  const image = await loadImage(file);
  const { sx, sy, side } = squareCrop(image.naturalWidth, image.naturalHeight);

  const canvas = document.createElement('canvas');
  canvas.width = AVATAR_SIZE;
  canvas.height = AVATAR_SIZE;
  const context = canvas.getContext('2d');
  if (!context) throw new Error(AVATAR_ERRORS.read);

  // A white base, so a transparent PNG does not turn black as a JPEG.
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, AVATAR_SIZE, AVATAR_SIZE);
  context.drawImage(image, sx, sy, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);

  return uploadCanvas(canvas, purpose);
}

/** Uploads a finished canvas as a JPEG and waits until the server has processed it. */
export async function uploadCanvas(canvas: HTMLCanvasElement, purpose: ImagePurpose): Promise<string> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
  if (!blob) throw new Error(AVATAR_ERRORS.read);
  const uploaded = await uploadImage(new File([blob], `${purpose}.jpg`, { type: 'image/jpeg' }), purpose);
  if (!uploaded.url) throw new Error(AVATAR_ERRORS.read);
  return uploaded.url;
}
