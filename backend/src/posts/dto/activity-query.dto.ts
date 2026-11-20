import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional } from 'class-validator';

/**
 * Query for the person's own activity list. Anything not declared here is
 * refused 400 by the global forbidNonWhitelisted pipe, so a caller cannot name
 * another user.
 */
export class ActivityQueryDto {
  /** Page size. The service clamps it into 1..50, like every other list. */
  @Type(() => Number)
  @IsOptional()
  @IsInt()
  limit?: number;

  /** "published" lists only the posts the person published (for their resume). */
  @IsOptional()
  @IsIn(['published'], { message: 'kind must be: published' })
  kind?: 'published';
}
