import type { Readable } from 'node:stream';

import { describe, expect, it, jest } from '@jest/globals';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { ROUTE_ARGS_METADATA } from '@nestjs/common/constants';
import sharp from 'sharp';

import { IS_PUBLIC_KEY } from '../../identity-service/auth/session/session.decorators';
import { PostAttachmentsService } from '../../post-service/post/attachments/post-attachments.service';
import { FeedController } from './feed.controller';
import { FeedService } from './feed.service';

/**
 * Phase 1 public preview image (GET /api/posts/:postId/public-preview).
 *
 * The route is @Public: anyone, signed in or not, with or without an NDA, gets
 * the ONE attachment the author designated as `details.publicPreviewAttachmentId`,
 * as a resized WebP. Everything else about the post stays behind the usual
 * published / audience / NDA checks.
 *
 * FeedService runs here against the REAL PostAttachmentsService, so the scan,
 * image-type and post-scope checks in displayForFeed are exercised, not mocked.
 * Only the database rows and the stored bytes are faked: findFirst filters
 * the fake rows by the same `where` the service sends.
 */

const POST = '00000000-0000-4000-8000-000000000001';
const OTHER_POST = '00000000-0000-4000-8000-000000000002';
const IMG = '00000000-0000-4000-8000-0000000000a1';
const IMG_NEW = '00000000-0000-4000-8000-0000000000a2';
const PDF = '00000000-0000-4000-8000-0000000000b1';
const FOREIGN_IMG = '00000000-0000-4000-8000-0000000000c1';
const NDA_FILE = '00000000-0000-4000-8000-0000000000d1';

type PostRow = {
  id: string;
  postType: string;
  accountType: string;
  accountId: string;
  status: string;
  deletedAt: Date | null;
  audience: string;
  details: Record<string, unknown>;
};

type AttachmentRow = {
  id: string;
  postId: string;
  storageRef: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  scanStatus: string;
  access: string;
};

const post = (over: Partial<PostRow> = {}): PostRow => ({
  id: POST,
  postType: 'ug_stem_project',
  accountType: 'individual',
  accountId: 'author-1',
  status: 'published',
  deletedAt: null,
  audience: 'public',
  details: { accessPolicy: 'PUBLIC', publicPreviewAttachmentId: IMG },
  ...over,
});

const attachment = (over: Partial<AttachmentRow> = {}): AttachmentRow => ({
  id: IMG,
  postId: POST,
  storageRef: `ref-${over.id ?? IMG}`,
  fileName: 'preview.png',
  contentType: 'image/png',
  sizeBytes: 1000,
  scanStatus: 'clean',
  access: 'open',
  ...over,
});

const streamOf = (buffer: Buffer): Readable =>
  ({
    async *[Symbol.asyncIterator]() {
      yield buffer;
    },
  }) as unknown as Readable;

let png: Buffer;
beforeAll(async () => {
  png = await sharp({ create: { width: 1200, height: 800, channels: 3, background: '#ff9933' } })
    .png()
    .toBuffer();
});

const make = (posts: PostRow[], attachments: AttachmentRow[]) => {
  const matches = (rowValue: unknown, wanted: unknown) => wanted === undefined || rowValue === wanted;
  const prisma = {
    post: {
      findFirst: jest.fn(async (args: { where: Partial<PostRow> }) => {
        const w = args.where;
        return (
          posts.find(
            (p) => matches(p.id, w.id) && matches(p.status, w.status) && matches(p.deletedAt, w.deletedAt),
          ) ?? null
        );
      }),
    },
    postAttachment: {
      findFirst: jest.fn(async (args: { where: { id: string; postId: string } }) => {
        const row = attachments.find((a) => a.id === args.where.id && a.postId === args.where.postId);
        if (!row) return null;
        const owner = posts.find((p) => p.id === row.postId);
        return { ...row, post: { id: row.postId, accountType: owner?.accountType, accountId: owner?.accountId } };
      }),
    },
    // Viewer scope lookups (post-visibility): an anonymous viewer has none.
    institutionAssociation: { findMany: async () => [] },
    institutionMember: { findMany: async () => [] },
  };
  const access = { canManage: jest.fn(async () => false) };
  // Parameters typed so toHaveBeenCalledWith(area, ref) type-checks.
  const storage = { read: jest.fn(async (_area: string, _ref: string) => streamOf(png)) };
  const attachmentsService = new PostAttachmentsService(prisma as never, access as never, storage as never);
  const displaySpy = jest.spyOn(attachmentsService, 'displayForFeed');
  const nda = {
    state: jest.fn(async () => 'none'),
    statesFor: jest.fn(async () => new Map()),
    unlocks: jest.fn(async () => false),
  };
  const feed = new FeedService(prisma as never, attachmentsService, {} as never, {} as never, nda as never);
  return { feed, prisma, access, storage, nda, displaySpy };
};

describe('public preview image: what is served', () => {
  it('1. serves the designated clean image of a published PUBLIC post as a resized WebP', async () => {
    const g = make([post()], [attachment()]);
    const file = await g.feed.publicPreviewImage(POST, 480);
    expect(file).not.toBeNull();
    expect(file?.contentType).toBe('image/webp');
    expect((await sharp(file!.content).metadata()).width).toBe(480);
    expect(file?.sizeBytes).toBe(file?.content.length);
  });

  it('2. serves the designated image of a published NDA_REQUIRED post', async () => {
    const g = make([post({ details: { accessPolicy: 'NDA_REQUIRED', publicPreviewAttachmentId: IMG } })], [attachment()]);
    const file = await g.feed.publicPreviewImage(POST, 960);
    expect(file?.contentType).toBe('image/webp');
  });

  it('3. needs no NDA approval and no viewer: the NDA service is never asked', async () => {
    const g = make([post({ details: { accessPolicy: 'NDA_REQUIRED', publicPreviewAttachmentId: IMG } })], [attachment()]);
    await g.feed.publicPreviewImage(POST, 480);
    expect(g.nda.unlocks).not.toHaveBeenCalled();
    expect(g.nda.state).not.toHaveBeenCalled();
    // The attachment service is called with no viewer id: no per-viewer grant applies.
    expect(g.displaySpy).toHaveBeenCalledWith(POST, IMG, '', 480);
  });
});

describe('public preview image: what is refused (null -> 404)', () => {
  it('4. an invalid designated id is refused before any attachment lookup', async () => {
    for (const bad of ['not-a-uuid', '../../etc/passwd', `${IMG}x`, 42, {}]) {
      const g = make([post({ details: { publicPreviewAttachmentId: bad } })], [attachment()]);
      await expect(g.feed.publicPreviewImage(POST, 480)).resolves.toBeNull();
      expect(g.prisma.postAttachment.findFirst).not.toHaveBeenCalled();
    }
  });

  it('5. an attachment that belongs to a different post is not found', async () => {
    const g = make(
      [post({ details: { publicPreviewAttachmentId: FOREIGN_IMG } }), post({ id: OTHER_POST, details: {} })],
      [attachment({ id: FOREIGN_IMG, postId: OTHER_POST })],
    );
    await expect(g.feed.publicPreviewImage(POST, 480)).resolves.toBeNull();
    expect(g.storage.read).not.toHaveBeenCalled();
  });

  it('6. a non-image attachment is refused', async () => {
    const g = make(
      [post({ details: { publicPreviewAttachmentId: PDF } })],
      [attachment({ id: PDF, contentType: 'application/pdf', fileName: 'patent.pdf' })],
    );
    await expect(g.feed.publicPreviewImage(POST, 480)).resolves.toBeNull();
    expect(g.storage.read).not.toHaveBeenCalled();
  });

  it('7. an unscanned (pending or stalled) image is refused', async () => {
    for (const scanStatus of ['pending', 'stalled', 'unknown']) {
      const g = make([post()], [attachment({ scanStatus })]);
      await expect(g.feed.publicPreviewImage(POST, 480)).resolves.toBeNull();
      expect(g.storage.read).not.toHaveBeenCalled();
    }
  });

  it('8. an infected or failed-scan image is refused', async () => {
    for (const scanStatus of ['infected', 'failed']) {
      const g = make([post()], [attachment({ scanStatus })]);
      await expect(g.feed.publicPreviewImage(POST, 480)).resolves.toBeNull();
      expect(g.storage.read).not.toHaveBeenCalled();
    }
  });

  it('9. removing the designation (key absent, empty or null) stops serving', async () => {
    for (const details of [{}, { publicPreviewAttachmentId: '' }, { publicPreviewAttachmentId: null }]) {
      const g = make([post({ details })], [attachment()]);
      await expect(g.feed.publicPreviewImage(POST, 480)).resolves.toBeNull();
      expect(g.prisma.postAttachment.findFirst).not.toHaveBeenCalled();
    }
  });

  it('10. replacing the designation serves only the new image', async () => {
    const g = make(
      [post({ details: { publicPreviewAttachmentId: IMG_NEW } })],
      [attachment(), attachment({ id: IMG_NEW })],
    );
    await expect(g.feed.publicPreviewImage(POST, 480)).resolves.not.toBeNull();
    expect(g.displaySpy).toHaveBeenCalledTimes(1);
    expect(g.displaySpy).toHaveBeenCalledWith(POST, IMG_NEW, '', 480);
    expect(g.storage.read).toHaveBeenCalledWith('clean', `ref-${IMG_NEW}`);
  });

  it('11. an unpublished (draft) or deleted post serves nothing', async () => {
    for (const over of [{ status: 'draft' }, { deletedAt: new Date('2026-11-20T00:00:00Z') }]) {
      const g = make([post(over)], [attachment()]);
      await expect(g.feed.publicPreviewImage(POST, 480)).resolves.toBeNull();
      expect(g.prisma.postAttachment.findFirst).not.toHaveBeenCalled();
    }
  });

  it('12a. widths other than 480 and 960 are refused (no arbitrary resize)', async () => {
    for (const width of [0, 100, 1400, Number.NaN, -480]) {
      const g = make([post()], [attachment()]);
      await expect(g.feed.publicPreviewImage(POST, width)).resolves.toBeNull();
      expect(g.prisma.post.findFirst).not.toHaveBeenCalled();
    }
  });

  it('12b. a designated "on_request" document is not handed out through the preview', async () => {
    const g = make([post()], [attachment({ access: 'on_request' })]);
    await expect(g.feed.publicPreviewImage(POST, 480)).resolves.toBeNull();
    expect(g.storage.read).not.toHaveBeenCalled();
  });

  it('12e. an institution-only post serves no public preview (the public route has no institution scope)', async () => {
    const g = make(
      [post({ audience: 'institution', accountType: 'institution', accountId: 'inst-1' })],
      [attachment()],
    );
    await expect(g.feed.publicPreviewImage(POST, 480)).resolves.toBeNull();
    expect(g.prisma.postAttachment.findFirst).not.toHaveBeenCalled();
    expect(g.storage.read).not.toHaveBeenCalled();
  });
});

describe('public preview route: direct endpoint manipulation', () => {
  const makeController = (result: unknown) => {
    const feed = { publicPreviewImage: jest.fn(async (_postId: string, _width: number) => result) };
    const controller = new FeedController(feed as never, {} as never);
    const response = { set: jest.fn() };
    return { feed, controller, response };
  };

  it('12c. is public, and takes only the post id and a width: no attachment id can be supplied', () => {
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, FeedController.prototype.publicPreview)).toBe(true);
    const args = Reflect.getMetadata(ROUTE_ARGS_METADATA, FeedController, 'publicPreview') as Record<
      string,
      { data?: string }
    >;
    const named = Object.values(args)
      .map((a) => a.data)
      .filter((d): d is string => typeof d === 'string');
    expect(named.sort()).toEqual(['postId', 'width']);
  });

  it('12d. answers 404 when nothing may be shown, and never caches the image', async () => {
    const none = makeController(null);
    await expect(none.controller.publicPreview(POST, '480', none.response as never)).rejects.toThrow(NotFoundException);

    const some = makeController({ content: Buffer.from('webp'), contentType: 'image/webp', sizeBytes: 4 });
    await some.controller.publicPreview(POST, '960', some.response as never);
    expect(some.feed.publicPreviewImage).toHaveBeenCalledWith(POST, 960);
    expect(some.response.set).toHaveBeenCalledWith(
      expect.objectContaining({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }),
    );
  });
});

describe('ordinary attachments of an NDA-protected post stay protected', () => {
  it('13. the normal image route still needs an approved NDA, whatever the preview designation', async () => {
    const g = make(
      [post({ details: { accessPolicy: 'NDA_REQUIRED', publicPreviewAttachmentId: IMG } })],
      [attachment(), attachment({ id: NDA_FILE, fileName: 'design.png' })],
    );
    g.nda.unlocks.mockResolvedValue(false);
    // Not the designated preview: refused.
    await expect(g.feed.displayAttachmentImage('viewer-1', POST, NDA_FILE, 480)).rejects.toThrow(ForbiddenException);
    // Even the designated preview, through the ordinary route, stays behind the NDA.
    await expect(g.feed.displayAttachmentImage('viewer-1', POST, IMG, 480)).rejects.toThrow(ForbiddenException);
    expect(g.storage.read).not.toHaveBeenCalled();
    // And the public route only ever reads the designated file.
    await g.feed.publicPreviewImage(POST, 480);
    expect(g.storage.read).toHaveBeenCalledTimes(1);
    expect(g.storage.read).toHaveBeenCalledWith('clean', `ref-${IMG}`);
  });
});
