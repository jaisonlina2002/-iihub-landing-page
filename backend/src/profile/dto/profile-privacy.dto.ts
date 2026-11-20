import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  Matches,
} from 'class-validator';

import {
  PROFILE_VISIBILITIES,
  VISIBILITY_AUDIENCES,
  VISIBILITY_PEOPLE_MAX,
} from '../profile.constants';

/**
 * Who can see the profile and whether contact details stay hidden. Saved from
 * the account page (PUT /api/profile/privacy), not from profile setup. Every
 * field is optional, so one control can be saved on its own.
 */
export class ProfilePrivacyDto {
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsOptional()
  @IsIn(PROFILE_VISIBILITIES as unknown as string[], {
    message: `Visibility must be one of: ${PROFILE_VISIBILITIES.join(', ')}`,
  })
  visibility?: string;

  /** With `custom`: which of the person's own groups can see the profile. */
  @Transform(({ value }) =>
    Array.isArray(value)
      ? [
          ...new Set(
            value
              .filter((item): item is string => typeof item === 'string')
              .map((item) => item.trim().toLowerCase()),
          ),
        ]
      : value,
  )
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(VISIBILITY_AUDIENCES.length)
  @IsIn(VISIBILITY_AUDIENCES as unknown as string[], { each: true })
  visibilityAudience?: string[];

  /** With `custom`: usernames of the people it is shared with. A leading "@" is ignored. */
  @Transform(({ value }) =>
    Array.isArray(value)
      ? [
          ...new Set(
            value
              .filter((item): item is string => typeof item === 'string')
              .map((item) => item.trim().replace(/^@/, '').toLowerCase())
              .filter(Boolean),
          ),
        ]
      : value,
  )
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(VISIBILITY_PEOPLE_MAX)
  @Matches(/^[a-z][a-z0-9._]{2,29}$/, {
    each: true,
    message: 'Each person must be a valid username',
  })
  visibilityPeople?: string[];

  /** Keep the email address and mobile number off the profile. */
  @IsOptional()
  @IsBoolean()
  hideContactInfo?: boolean;

  /** Whether custom alerts built by others may use this profile (school, organisation, city, skills). */
  @IsOptional()
  @IsBoolean()
  allowAlertMatching?: boolean;
}
