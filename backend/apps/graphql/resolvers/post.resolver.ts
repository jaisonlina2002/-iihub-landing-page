import { Args, Context, ID, Query, Resolver } from '@nestjs/graphql';

import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { FeedService } from '../../feed-service/posts/feed.service';
import { CurrentSession } from '../../identity-service/auth/session/session.decorators';
import type { AuthenticatedRequest, SessionPrincipal } from '../../identity-service/auth/session/session.types';
import type { GraphqlLoaders } from '../loaders/graphql-loaders';
import { GraphqlRateLimitService } from '../safety/graphql-safety';
import { PostDetailGql } from '../types/graphql.types';

@Resolver(() => PostDetailGql)
export class PostResolver {
  constructor(
    private readonly feed: FeedService,
    private readonly prisma: PrismaService,
    private readonly rateLimit: GraphqlRateLimitService,
  ) {}

  @Query(() => PostDetailGql, { name: 'post' })
  async post(
    @CurrentSession() session: SessionPrincipal,
    @Args('id', { type: () => ID }) id: string,
    @Context() ctx: { req?: AuthenticatedRequest; loaders?: GraphqlLoaders },
  ): Promise<PostDetailGql> {
    await this.rateLimit.enforce('post', ctx?.req);
    const { post } = await this.feed.detail(session.userId, id);

    let relationshipState = post.mine ? 'self' : 'none';
    if (!post.mine && post.accountType === 'individual' && post.author.username && ctx?.loaders) {
      const authorRow = await this.prisma.user.findUnique({
        where: { username: post.author.username },
        select: { id: true },
      });
      if (authorRow) {
        const rel = await ctx.loaders.relationshipStatus.load(authorRow.id);
        relationshipState = rel.state;
      }
    }

    return {
      id: post.id,
      postType: post.postType,
      accountType: post.accountType,
      audience: post.audience,
      title: post.title,
      body: post.body,
      tags: Array.isArray(post.tags) ? post.tags : null,
      publishedAt: post.publishedAt instanceof Date ? post.publishedAt.toISOString() : String(post.publishedAt),
      author: {
        displayName: post.author.displayName,
        avatarUrl: post.author.avatarUrl ?? null,
        username: post.author.username ?? null,
        logoUrl: post.author.logoUrl ?? null,
        verified: Boolean(post.author.verified),
      },
      detailsJson: JSON.stringify(post.details ?? {}),
      stats: post.stats,
      mine: post.mine,
      applied: post.applied,
      gated: post.gated,
      ndaState: post.ndaState,
      viewerRelationship: { state: relationshipState },
      attachments: post.attachments.map((a) => ({
        id: a.id,
        postId: a.postId,
        fileName: a.fileName,
        contentType: a.contentType,
        sizeBytes: a.sizeBytes,
        uploadedAt: a.uploadedAt instanceof Date ? a.uploadedAt.toISOString() : String(a.uploadedAt),
        scanStatus: a.scanStatus,
        access: a.access,
      })),
      images: post.images.map((img) => ({
        assetId: img.assetId,
        position: img.position,
        caption: img.caption ?? null,
        altText: img.altText ?? null,
        width: img.width ?? null,
        height: img.height ?? null,
        url: img.url,
        urls: Object.entries(img.urls ?? {}).map(([width, url]) => ({ width, url })),
      })),
    };
  }
}
