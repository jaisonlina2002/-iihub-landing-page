import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

import { FEED_MAX_LIMIT } from '../feed.service';

/** GET /api/feed/page/:kind/:slug - one page's published posts, keyset-paged. */
export class PagePostsQueryDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? Number.parseInt(value, 10) : value))
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(FEED_MAX_LIMIT)
  limit?: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  cursor?: string;

  /** "true" keeps only posts people can apply to (the page's Openings). */
  @IsOptional()
  @IsIn(['true', 'false'])
  openings?: 'true' | 'false';
}
