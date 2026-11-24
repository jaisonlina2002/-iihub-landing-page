import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

import { USERNAME_PATTERN } from '../../../identity-service/auth/dto/email-or-username.validator';
import { ACCOUNT_ROLES } from '../../../identity-service/auth/registration/registration.constants';

import {
  AVATAR_PATTERN,
  PROFILE_LIMITS,
  PROFILE_MESSAGES,
} from '../profile.constants';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

// Empty string means "clear" for location/about; undefined means "leave as is".
const trimOrNull = ({ value }: { value: unknown }) => {
  const trimmed = trim({ value });
  return trimmed === '' ? null : trimmed;
};

// An empty username is not a change - users.username is NOT NULL.
const trimToUndefined = ({ value }: { value: unknown }) => {
  const trimmed = trim({ value });
  return trimmed === '' ? undefined : trimmed;
};

/**
 * M2-4-05 step 1 (About you). Every field is optional: the screen saves
 * whatever the person filled in when they press Next, so leaving halfway
 * loses nothing. Personas land in users.account_role (the five individual
 * values from M2-4-03).
 */
export class ProfileStep1Dto {
  @Transform(({ value }) => {
    const trimmed = trimToUndefined({ value });
    return typeof trimmed === 'string' ? trimmed.toLowerCase() : trimmed;
  })
  @IsOptional()
  @Matches(USERNAME_PATTERN, { message: PROFILE_MESSAGES.USERNAME_FORMAT })
  username?: string;

  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(PROFILE_LIMITS.LOCATION_MAX)
  location?: string | null;

  // "About me" in the UI; stored in users.bio (there is no headline column).
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(PROFILE_LIMITS.ABOUT_MAX, { message: PROFILE_MESSAGES.ABOUT_MAX })
  about?: string | null;

  // Private; used only to know whether the person is under 18. "YYYY-MM-DD".
  // Empty leaves it as it is (it cannot be cleared); the service checks the day.
  @Transform(trimOrNull)
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Date of birth must look like 2008-04-23.' })
  dateOfBirth?: string | null;

  // The profile picture: a small data URL the browser built, or an https link.
  // Empty / null removes it; absent leaves it as is.
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(PROFILE_LIMITS.AVATAR_MAX_CHARS, {
    message: PROFILE_MESSAGES.AVATAR_FORMAT,
  })
  @Matches(AVATAR_PATTERN, { message: PROFILE_MESSAGES.AVATAR_FORMAT })
  avatarUrl?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(PROFILE_LIMITS.PERSONAS_MAX)
  @ArrayUnique()
  @IsIn(ACCOUNT_ROLES as unknown as string[], { each: true })
  personas?: string[];
}
