import sharp = require('sharp');

import { ImageRejectedError, parseCrop, processImage, sniffImageType } from './image-processing';

async function jpeg(width: number, height: number, withGps = false): Promise<Buffer> {
  let image = sharp({ create: { width, height, channels: 3, background: { r: 200, g: 50, b: 50 } } }).jpeg();
  if (withGps) image = image.withExif({ IFD0: { Copyright: 'secret-owner' }, IFD3: { GPSLatitudeRef: 'N' } });
  return image.toBuffer();
}

const rejectReason = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ImageRejectedError) return error.reason;
    throw error;
  }
  return 'accepted';
};

describe('image processing', () => {
  it('sniffs only real JPEG, PNG and WebP content', () => {
    expect(sniffImageType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpeg');
    expect(sniffImageType(Buffer.from('%PDF-1.7'))).toBeNull();
    expect(sniffImageType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg">'))).toBeNull();
    expect(sniffImageType(Buffer.from('GIF89a'))).toBeNull();
  });

  it('re-encodes to WebP, strips metadata and makes the purpose sizes', async () => {
    const result = await processImage(await jpeg(2000, 1000, true), 'post-image', null);
    expect(result.width).toBe(2000);
    expect(result.variants.map((v) => v.width)).toEqual([480, 960, 1600]);
    const meta = await sharp(result.master).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.exif).toBeUndefined();
    expect(result.master.includes(Buffer.from('secret-owner'))).toBe(false);
    expect((await sharp(result.variants[0].content).metadata()).width).toBe(480);
  });

  it('applies the crop on the server', async () => {
    const result = await processImage(await jpeg(1000, 800), 'avatar', { x: 100, y: 100, width: 500, height: 500 });
    expect([result.width, result.height]).toEqual([500, 500]);
    expect(result.variants.map((v) => v.width)).toEqual([160, 480]);
  });

  it('never enlarges a small image', async () => {
    const result = await processImage(await jpeg(300, 200), 'cover', null);
    expect(result.variants).toHaveLength(1);
    expect((await sharp(result.variants[0].content).metadata()).width).toBe(300);
  });

  it('caps the master at 4096 px', async () => {
    const big = await sharp({ create: { width: 5000, height: 1000, channels: 3, background: '#000' } }).png().toBuffer();
    expect((await processImage(big, 'post-image', null)).width).toBe(4096);
  });

  it('refuses what breaks the rules', async () => {
    expect(await rejectReason(processImage(Buffer.from('%PDF-1.7 not an image'), 'avatar', null))).toBe('unsupported_type');
    expect(await rejectReason(processImage(await jpeg(40, 40), 'avatar', null))).toBe('too_small');
    expect(
      await rejectReason(processImage(await jpeg(500, 500), 'avatar', { x: 400, y: 0, width: 200, height: 200 })),
    ).toBe('bad_crop');
    const corrupt = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(500, 1)]);
    expect(await rejectReason(processImage(corrupt, 'avatar', null))).toBe('unreadable');
    const huge = await sharp({ create: { width: 8000, height: 6000, channels: 3, background: '#fff' } })
      .jpeg({ quality: 10 })
      .toBuffer();
    expect(await rejectReason(processImage(huge, 'post-image', null))).toBe('too_many_pixels');
  });

  it('parses only a well-formed crop rectangle', () => {
    expect(parseCrop(undefined)).toBeNull();
    expect(parseCrop('{"x":1,"y":2,"width":3,"height":4}')).toEqual({ x: 1, y: 2, width: 3, height: 4 });
    for (const bad of ['{', '{"x":-1,"y":0,"width":1,"height":1}', '{"x":0.5,"y":0,"width":1,"height":1}', '{"x":0,"y":0,"width":0,"height":1}']) {
      expect(() => parseCrop(bad)).toThrow(ImageRejectedError);
    }
  });
});
