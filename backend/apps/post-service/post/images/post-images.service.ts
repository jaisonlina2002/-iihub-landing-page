import {
  BadRequestException,
  Inject,
  Injectable,
} from '@nestjs/common';

import { MEDIA_CONFIG, type MediaConfig } from '../../../media-service/media-store/media-assets.service';
import { publicVariantUrl } from '../../../media-service/media-store/media-layout';
import { PrismaService } from '../../../../libs/database/postgres/prisma.service';
import { PostAccessService } from '../attachments/post-access.service';

export const POST_IMAGES_MAX = 5;
export const POST_IMAGE_CAPTION_MAX = 200;
export const POST_IMAGE_ALT_MAX = 250;

export const POST_IMAGE_MESSAGES = {
  TOO_MANY: `A post can have at most ${POST_IMAGES_MAX} pictures.`,
  DUPLICATE: 'The same picture is listed twice.',
  NOT_READY: 'One of the pictures is not ready yet, or is not yours. Upload it again.',
  CAPTION_TOO_LONG: `Captions can be at most ${POST_IMAGE_CAPTION_MAX} characters.`,
  ALT_TOO_LONG: `Alt text can be at most ${POST_IMAGE_ALT_MAX} characters.`,
} as const;

export interface PostImageInput {
  assetId: string;
  caption?: string | null;
  altText?: string | null;
}

/** What readers get: display sizes only (signed on the way out), never a path. */
export interface PostImageView {
  assetId: string;
  position: number;
  caption: string | null;
  altText: string | null;
  width: number | null;
  height: number | null;
  /** The size cards show (960 px, or the largest smaller one). */
  url: string;
  /** Every display size by width. */
  urls: Record<string, string>;
}

/** Plain text: control characters out, whitespace collapsed. */
function plain(value: unknown, max: number, tooLong: string): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw new BadRequestException(tooLong);
  const text = Array.from(value, (ch) => {
    const code = ch.charCodeAt(0);
    return code < 0x20 || code === 0x7f ? ' ' : ch;
  })
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length > max) throw new BadRequestException(tooLong);
  return text || null;
}

/**
 * The pictures of a post. Only someone who may manage the post can set them;
 * each picture must be the caller's own ready post image (uploaded through
 * /api/media/images with purpose post-image, so it has been scanned,
 * re-encoded and stripped of location data).
 */
@Injectable()
export class PostImagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: PostAccessService,
    @Inject(MEDIA_CONFIG) private readonly media: MediaConfig,
  ) {}

  /** Replaces the post's pictures with this ordered list (empty clears them). */
  async set(userId: string, postId: string, input: unknown): Promise<PostImageView[]> {
    await this.access.findManageablePost(userId, postId);
    if (!Array.isArray(input)) throw new BadRequestException(POST_IMAGE_MESSAGES.NOT_READY);
    if (input.length > POST_IMAGES_MAX) throw new BadRequestException(POST_IMAGE_MESSAGES.TOO_MANY);
    const items = input.map((raw) => {
      const item = (raw ?? {}) as Record<string, unknown>;
      if (typeof item.assetId !== 'string' || !/^[0-9a-f-]{36}$/.test(item.assetId)) {
        throw new BadRequestException(POST_IMAGE_MESSAGES.NOT_READY);
      }
      return {
        assetId: item.assetId,
        caption: plain(item.caption, POST_IMAGE_CAPTION_MAX, POST_IMAGE_MESSAGES.CAPTION_TOO_LONG),
        altText:
          item.altText === undefined ? undefined : plain(item.altText, POST_IMAGE_ALT_MAX, POST_IMAGE_MESSAGES.ALT_TOO_LONG),
      };
    });
    const ids = items.map((i) => i.assetId);
    if (new Set(ids).size !== ids.length) throw new BadRequestException(POST_IMAGE_MESSAGES.DUPLICATE);

    const assets = ids.length
      ? await this.prisma.mediaAsset.findMany({
          where: { id: { in: ids }, ownerUserId: userId, purpose: 'post-image', status: 'ready' },
          select: { id: true, postImage: { select: { postId: true } } },
        })
      : [];
    // Each picture: the caller's own, ready, and not already on another post.
    const usable = new Set(assets.filter((a) => !a.postImage || a.postImage.postId === postId).map((a) => a.id));
    if (ids.some((id) => !usable.has(id))) throw new BadRequestException(POST_IMAGE_MESSAGES.NOT_READY);

    await this.prisma.$transaction(async (tx) => {
      const previous = await tx.postImage.findMany({ where: { postId }, select: { assetId: true } });
      await tx.postImage.deleteMany({ where: { postId } });
      if (items.length) {
        await tx.postImage.createMany({
          data: items.map((item, position) => ({ postId, position, assetId: item.assetId, caption: item.caption })),
        });
      }
      for (const item of items) {
        if (item.altText !== undefined) {
          await tx.mediaAsset.update({ where: { id: item.assetId }, data: { altText: item.altText } });
        }
      }
      // Pictures taken off the post are released; the media worker removes their files.
      const removed = previous.map((p) => p.assetId).filter((id) => !ids.includes(id));
      if (removed.length) {
        await tx.mediaAsset.updateMany({
          where: { id: { in: removed } },
          data: { status: 'deleted', deletedAt: new Date() },
        });
      }
    });
    return (await this.imagesFor([postId])).get(postId) ?? [];
  }

  /** The post's pictures for its manager (the editor). */
  async list(userId: string, postId: string): Promise<PostImageView[]> {
    await this.access.findManageablePost(userId, postId);
    return (await this.imagesFor([postId])).get(postId) ?? [];
  }

  /**
   * The pictures of many posts in one query, for the feed. Only ready images;
   * the caller decides who may see a post (and withholds pictures of a locked
   * post), exactly as for attachments.
   */
  async imagesFor(postIds: string[]): Promise<Map<string, PostImageView[]>> {
    const result = new Map<string, PostImageView[]>();
    if (!postIds.length) return result;
    const rows = await this.prisma.postImage.findMany({
      where: { postId: { in: postIds }, asset: { status: 'ready' } },
      orderBy: [{ postId: 'asc' }, { position: 'asc' }],
      select: {
        postId: true,
        position: true,
        caption: true,
        asset: { select: { id: true, version: true, widths: true, width: true, height: true, altText: true } },
      },
    });
    for (const row of rows) {
      const widths = [...row.asset.widths].sort((a, b) => a - b);
      if (!widths.length) continue;
      const urls: Record<string, string> = {};
      for (const width of widths) {
        urls[String(width)] = publicVariantUrl(this.media.publicBaseUrl, 'post-image', row.asset.id, row.asset.version, width);
      }
      const shown = widths.filter((w) => w <= 960).pop() ?? widths[0];
      const list = result.get(row.postId) ?? [];
      list.push({
        assetId: row.asset.id,
        position: row.position,
        caption: row.caption,
        altText: row.asset.altText,
        width: row.asset.width,
        height: row.asset.height,
        url: urls[String(shown)],
        urls,
      });
      result.set(row.postId, list);
    }
    return result;
  }
}
