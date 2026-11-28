import { BadRequestException } from '@nestjs/common';
import { Args, Context, Int, Query, Resolver } from '@nestjs/graphql';

import { OptionalAuth, OptionalSession } from '../../identity-service/auth/session/session.decorators';
import type { AuthenticatedRequest, SessionPrincipal } from '../../identity-service/auth/session/session.types';
import { SearchService, type SearchKind } from '../../search-service/search/search.service';
import { GraphqlRateLimitService } from '../safety/graphql-safety';
import { SearchPageGql, SearchSuggestResultGql } from '../types/graphql.types';

const VALID_SEARCH_KINDS: ReadonlySet<string> = new Set(['people', 'posts', 'orgs']);

@Resolver()
export class SearchResolver {
  constructor(
    private readonly searchService: SearchService,
    private readonly rateLimit: GraphqlRateLimitService,
  ) {}

  @OptionalAuth()
  @Query(() => SearchSuggestResultGql, { name: 'suggest' })
  async suggest(
    @OptionalSession() session: SessionPrincipal | null,
    @Args('q') q: string,
    @Context() ctx: { req?: AuthenticatedRequest },
  ): Promise<SearchSuggestResultGql> {
    await this.rateLimit.enforce('suggest', ctx?.req);
    const res = await this.searchService.suggest(session?.userId ?? null, q);
    return {
      people: res.people as unknown as SearchSuggestResultGql['people'],
      orgs: res.orgs as unknown as SearchSuggestResultGql['orgs'],
      posts: (res.posts as Array<Record<string, unknown>>).map((p) => ({
        id: String(p.id),
        postType: String(p.postType),
        title: (p.title as string | null) ?? null,
        excerpt: (p.excerpt as string | null) ?? null,
        publishedAt: p.publishedAt instanceof Date ? p.publishedAt.toISOString() : String(p.publishedAt),
        author: p.author as SearchSuggestResultGql['posts'][number]['author'],
      })),
    };
  }

  @OptionalAuth()
  @Query(() => SearchPageGql, { name: 'search' })
  async search(
    @OptionalSession() session: SessionPrincipal | null,
    @Args('q') q: string,
    @Args('kind') kind: SearchKind,
    @Args('cursor', { nullable: true }) cursor?: string,
    @Args('limit', { type: () => Int, nullable: true }) limit?: number,
    @Args('school', { nullable: true }) school?: string,
    @Args('org', { nullable: true }) org?: string,
    @Args('city', { nullable: true }) city?: string,
    @Context() ctx?: { req?: AuthenticatedRequest },
  ): Promise<SearchPageGql> {
    if (!VALID_SEARCH_KINDS.has(kind)) {
      throw new BadRequestException('Invalid search kind.');
    }
    await this.rateLimit.enforce('search', ctx?.req);
    const page = await this.searchService.search(
      session?.userId ?? null,
      q,
      kind,
      { school, org, city },
      cursor,
      limit ?? 15,
    );
    return {
      people: kind === 'people' ? (page.items as unknown as SearchPageGql['people']) : [],
      orgs: kind === 'orgs' ? (page.items as unknown as SearchPageGql['orgs']) : [],
      posts:
        kind === 'posts'
          ? (page.items as Array<Record<string, unknown>>).map((p) => ({
              id: String(p.id),
              postType: String(p.postType),
              title: (p.title as string | null) ?? null,
              excerpt: (p.excerpt as string | null) ?? null,
              publishedAt: p.publishedAt instanceof Date ? p.publishedAt.toISOString() : String(p.publishedAt),
              author: p.author as SearchPageGql['posts'][number]['author'],
            }))
          : [],
      nextCursor: page.nextCursor,
    };
  }
}
