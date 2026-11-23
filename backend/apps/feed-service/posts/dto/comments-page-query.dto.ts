import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

import { COMMENTS_PAGE_MAX } from '../engagement.service';

/**
 * GET /api/feed/:postId/comments and .../comments/:commentId/replies. Both
 * optional; with neither, the comments list answers as before (the first
 * page, oldest first). The service clamps the reply page to its own maximum.
 */
export class CommentsPageQueryDto {
  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(COMMENTS_PAGE_MAX)
  limit?: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  cursor?: string;
}
