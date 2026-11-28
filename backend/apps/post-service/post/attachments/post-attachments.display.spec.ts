import type { Readable } from 'node:stream';

import { jest } from '@jest/globals';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import sharp from 'sharp';

import { PostAttachmentsService } from './post-attachments.service';

/**
 * The inline display variant: same access rules as the original, but a small
 * WebP the browser can cache. Unit-level so it runs without Postgres/Redis.
 */
describe('PostAttachmentsService.displayForFeed', () => {
  const make = () => {
    const prisma = {
      postAttachment: {
        findFirst: jest.fn<() => Promise<unknown>>(),
      },
    };
    const access = { canManage: jest.fn<() => Promise<boolean>>() };
    const storage = { read: jest.fn<() => Promise<Readable>>() };
    return {
      prisma,
      access,
      storage,
      service: new PostAttachmentsService(prisma as never, access as never, storage as never),
    };
  };

  const row = (overrides: Record<string, unknown> = {}) => ({
    id: 'att-1',
    storageRef: 'ref-1',
    fileName: 'poster.png',
    contentType: 'image/png',
    sizeBytes: 1000,
    scanStatus: 'clean',
    access: 'open',
    post: { id: 'p1', accountType: 'individual', accountId: 'author-1' },
    ...overrides,
  });

  const streamOf = (buffer: Buffer): Readable =>
    ({
      async *[Symbol.asyncIterator]() {
        yield buffer;
      },
    }) as unknown as Readable;

  it('resizes a clean image to the requested WebP width', async () => {
    const g = make();
    const source = await sharp({
      create: { width: 2000, height: 1200, channels: 3, background: '#ff9933' },
    })
      .png()
      .toBuffer();
    g.prisma.postAttachment.findFirst.mockResolvedValue(row());
    g.storage.read.mockResolvedValue(streamOf(source));

    const result = await g.service.displayForFeed('p1', 'att-1', 'viewer-1', 480);
    expect(result.contentType).toBe('image/webp');
    const meta = await sharp(result.content).metadata();
    expect(meta.width).toBe(480);
    expect(result.sizeBytes).toBe(result.content.length);
  });

  it('refuses a width outside the two card sizes', async () => {
    const g = make();
    await expect(g.service.displayForFeed('p1', 'att-1', 'viewer-1', 1400)).rejects.toThrow(
      '480 or 960',
    );
    expect(g.storage.read).not.toHaveBeenCalled();
  });

  it('keeps the original reader access rules', async () => {
    const g = make();
    g.prisma.postAttachment.findFirst.mockResolvedValue(row({ access: 'on_request' }));
    g.access.canManage.mockResolvedValue(false);
    await expect(g.service.displayForFeed('p1', 'att-1', 'viewer-1', 480)).rejects.toThrow(
      ForbiddenException,
    );

    g.prisma.postAttachment.findFirst.mockResolvedValue(null);
    await expect(g.service.displayForFeed('p1', 'other', 'viewer-1', 480)).rejects.toThrow(
      NotFoundException,
    );
  });
});
