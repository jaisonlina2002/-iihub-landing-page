import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

import { POST_DOMAIN_IDS, POST_TYPE_CODES } from '../post-types.constants';

/**
 * Feed query (M2-5-PST-09). Every field optional; anything not declared here
 * is refused 400 by the global forbidNonWhitelisted pipe, so filters cannot
 * smuggle extra behaviour. `domain`/`type` must be real catalog ids, or the
 * filter is a lie.
 */
export class FeedQueryDto {
  /** Page size. The service clamps it into 1..50, like every other list. */
  @Type(() => Number)
  @IsOptional()
  @IsInt()
  limit?: number;

  @Type(() => Number)
  @IsOptional()
  @IsInt()
  offset?: number;

  @IsOptional()
  @IsIn(POST_DOMAIN_IDS as unknown as string[], {
    message: `domain must be one of: ${POST_DOMAIN_IDS.join(', ')}`,
  })
  domain?: string;

  @IsOptional()
  @IsIn(POST_TYPE_CODES as unknown as string[], {
    message: `type must be one of: ${POST_TYPE_CODES.join(', ')}`,
  })
  type?: string;

  /**
   * `mine` scopes the page to the viewer's own account - a person's own
   * published posts, or their organisation's / institution's. Nothing else is
   * a scope, so a typo is a 400 rather than a silently global page. The
   * account itself is resolved from the session, never from this string.
   */
  @IsOptional()
  @IsIn(['mine'], { message: 'account must be: mine' })
  account?: string;

  /**
   * Opaque keyset cursor from the previous `account=mine` page. Only that
   * scope pages by keyset; the service refuses a cursor anywhere else.
   */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  cursor?: string;
}
