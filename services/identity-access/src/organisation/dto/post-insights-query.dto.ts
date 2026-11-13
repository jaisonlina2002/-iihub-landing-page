import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsUUID } from 'class-validator';

import { POST_INSIGHTS_MAX } from '../org-dashboard.service';

/** GET /api/org/post-insights?ids=<uuid>,<uuid>... - one feed page of the account's own posts. */
export class PostInsightsQueryDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.split(',').map((id) => id.trim()).filter(Boolean) : value,
  )
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(POST_INSIGHTS_MAX)
  @IsUUID('all', { each: true })
  ids!: string[];
}
