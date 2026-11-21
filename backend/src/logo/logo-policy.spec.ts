import { describe, expect, it } from '@jest/globals';
import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';

import { LOGO_MESSAGES, LOGO_UPLOAD } from './logo.constants';
import { inspectLogo, type IncomingLogoFile } from './logo-policy';

const pngBuffer = () =>
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
const jpgBuffer = () => Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x00]);
const gifBuffer = () => Buffer.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]);

const file = (over: Partial<IncomingLogoFile> = {}) => ({
  originalname: 'logo.png',
  mimetype: 'image/png',
  size: 123,
  buffer: pngBuffer(),
  ...over,
});

describe('inspectLogo', () => {
  it('accepts a PNG whose bytes match its declaration', async () => {
    const inspected = await inspectLogo(file());
    expect(inspected).toMatchObject({ contentType: 'image/png', sizeBytes: 123 });
  });

  it('accepts a JPG whose bytes match its declaration', async () => {
    const inspected = await inspectLogo(
      file({ originalname: 'logo.jpg', mimetype: 'image/jpeg', buffer: jpgBuffer() }),
    );
    expect(inspected.contentType).toBe('image/jpeg');
  });

  it('refuses anything that is not a PNG or a JPG', async () => {
    for (const f of [
      file({ originalname: 'logo.gif', mimetype: 'image/gif', buffer: gifBuffer() }),
      file({ originalname: 'logo.svg', mimetype: 'image/svg+xml', buffer: Buffer.from('<svg/>') }),
      file({ originalname: 'logo.webp', mimetype: 'image/webp', buffer: gifBuffer() }),
      file({ originalname: 'logo.zip', mimetype: 'application/zip', buffer: gifBuffer() }),
    ]) {
      await expect(inspectLogo(f)).rejects.toBeInstanceOf(BadRequestException);
    }
  });

  it('refuses when the bytes do not match the declared type', async () => {
    await expect(
      inspectLogo(file({ originalname: 'logo.png', mimetype: 'image/png', buffer: gifBuffer() })),
    ).rejects.toMatchObject({ message: LOGO_MESSAGES.CONTENT_MISMATCH });
    await expect(
      inspectLogo(file({ originalname: 'logo.jpg', mimetype: 'image/jpeg', buffer: pngBuffer() })),
    ).rejects.toMatchObject({ message: LOGO_MESSAGES.CONTENT_MISMATCH });
  });

  it('refuses when the extension and the declared type disagree', async () => {
    await expect(
      inspectLogo(file({ originalname: 'logo.jpg', mimetype: 'image/png' })),
    ).rejects.toMatchObject({ message: LOGO_MESSAGES.CONTENT_MISMATCH });
  });

  it(`refuses beyond the ${LOGO_UPLOAD.MAX_BYTES / (1024 * 1024)} MB cap`, async () => {
    await expect(
      inspectLogo(file({ size: LOGO_UPLOAD.MAX_BYTES + 1 })),
    ).rejects.toBeInstanceOf(PayloadTooLargeException);
  });

  it('refuses an empty file, and a missing one', async () => {
    await expect(inspectLogo(file({ size: 0 }))).rejects.toBeInstanceOf(BadRequestException);
    await expect(inspectLogo(undefined)).rejects.toBeInstanceOf(BadRequestException);
  });
});
