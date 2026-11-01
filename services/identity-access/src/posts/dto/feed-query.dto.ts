import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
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
}
