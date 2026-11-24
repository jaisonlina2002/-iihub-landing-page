import { Transform } from 'class-transformer';
import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';

import { COVER_PATTERN, PROFILE_LIMITS, PROFILE_MESSAGES } from '../profile.constants';

/**
 * PUT /api/profile/cover. `cover` is a built-in preset id or a small image data
 * URL; an empty value (or null) goes back to the default cover.
 */
export class ProfileCoverDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (value === '' ? null : value))
  @IsString({ message: PROFILE_MESSAGES.COVER_FORMAT })
  @MaxLength(PROFILE_LIMITS.COVER_MAX_CHARS, { message: PROFILE_MESSAGES.COVER_FORMAT })
  @Matches(COVER_PATTERN, { message: PROFILE_MESSAGES.COVER_FORMAT })
  cover?: string | null;
}
