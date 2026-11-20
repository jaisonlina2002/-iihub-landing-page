import { Transform } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

import { POST_TYPE_CODES } from '../../post-types';

export const TITLE_MAX = 255;
export const BODY_MAX = 5000;

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/**
 * Create a draft. Only the type is required: a draft may be saved half empty.
 * There is no account id here on purpose - the account comes from the session.
 */
export class CreateDraftDto {
  @IsIn(POST_TYPE_CODES as unknown as string[], {
    message: `postType must be one of: ${POST_TYPE_CODES.join(', ')}`,
  })
  postType!: string;

  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(TITLE_MAX)
  title?: string;

  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(BODY_MAX)
  body?: string;

  /** Type-specific fields. Shape is validated per type later; here a plain object. */
  @IsOptional()
  @IsObject()
  details?: Record<string, unknown>;
}

/**
 * Edit a draft. `expectedVersion` is the version the editor loaded: a save
 * based on an older one is refused (409) instead of overwriting newer work.
 */
export class UpdateDraftDto {
  @IsInt()
  @Min(1)
  expectedVersion!: number;

  @IsOptional()
  @IsIn(POST_TYPE_CODES as unknown as string[], {
    message: `postType must be one of: ${POST_TYPE_CODES.join(', ')}`,
  })
  postType?: string;

  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(TITLE_MAX)
  title?: string;

  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(BODY_MAX)
  body?: string;

  @IsOptional()
  @IsObject()
  details?: Record<string, unknown>;
}
