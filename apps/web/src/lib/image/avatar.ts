/**
 * Profile-picture helpers. The browser does the work: it centre-crops the
 * chosen photo to a square, shrinks it to 256px and re-encodes it as a small
 * JPEG data URL, so the API only ever receives a ~20-40 KB string (the server
 * caps it at 60,000 characters).
 */

export const AVATAR_SIZE = 256;
/** Stay under the server's 60,000-character cap with room to spare. */
export const AVATAR_MAX_CHARS = 55_000;
export const AVATAR_MAX_FILE_BYTES = 8 * 1024 * 1024;
export const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

export const AVATAR_ERRORS = {
  type: 'Choose a JPG, PNG or WebP image.',
  size: 'That file is too large. Choose an image under 8 MB.',
  read: 'We could not read that image. Try a different one.',
  tooBig: 'That image is too detailed to use. Try a simpler photo.',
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
 * Crops to a square, shrinks to 256px and encodes as JPEG, lowering the
 * quality until the result fits the size budget. Rejects with a message that
 * is safe to show to the person.
 */
export async function fitAvatar(file: File): Promise<string> {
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

  for (const quality of [0.86, 0.75, 0.62, 0.5, 0.4]) {
    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    if (dataUrl.length <= AVATAR_MAX_CHARS) return dataUrl;
  }
  throw new Error(AVATAR_ERRORS.tooBig);
}
