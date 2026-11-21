/** Limits and message bodies for the org/institution logo. */

export const LOGO_MESSAGES = {
  NOT_SET: 'No logo is set yet.',
  MISSING_FILE: 'Choose an image to upload.',
  TOO_LARGE: 'A logo can be up to 2 MB.',
  BAD_NAME: 'That file name is not valid. Rename the file and try again.',
  UNSUPPORTED: 'Upload a PNG or JPG image.',
  CONTENT_MISMATCH: 'The file does not match its type. Save it again as a PNG or JPG and re-upload.',
  INFECTED: 'That file failed the security scan and was not accepted.',
  SCAN_FAILED: 'That file could not be checked. Upload it again.',
  PENDING_SCAN:
    'This logo is waiting for a security scan and cannot be shown yet.',
  STORAGE_UNAVAILABLE: 'Logo storage is unavailable. Please try again.',
  SAVE_FAILED: 'The logo could not be saved. Please try again.',
  PAGE_NOT_FOUND: 'Page not found.',
  NOT_FOUND: 'Not found.',
} as const;

/** The multipart field the file arrives in. Same name the attachments use. */
export const LOGO_UPLOAD = {
  FIELD: 'file',
  MAX_BYTES: 2 * 1024 * 1024,
} as const;
