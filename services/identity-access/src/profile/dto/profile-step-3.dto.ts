import { Transform } from 'class-transformer';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';

import {
  LANGUAGE_LEVEL_MAX,
  PROFILE_LIMITS,
  PROFILE_VISIBILITIES,
  VISIBILITY_AUDIENCES,
  VISIBILITY_PEOPLE_MAX,
} from '../profile.constants';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

// Empty string means "clear the link"; undefined leaves it as is.
const trimOrNull = ({ value }: { value: unknown }) => {
  const trimmed = trim({ value });
  return trimmed === '' ? null : trimmed;
};

/** One language row (users.languages JSON: [{ language, level }]). */
export class LanguageEntryDto {
  // The UI drafts { name, level }; legacy payloads send { language, level }.
  // class-transformer only runs @Transform for keys present in the source,
  // so both keys validate themselves and the service folds them together.
  @Transform(trim)
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  name?: string;

  @Transform(trim)
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  language?: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(LANGUAGE_LEVEL_MAX)
  level!: string;
}

/**
 * M2-4-05 step 3 (Show your work). Skills are normalised to lower-case and
 * de-duplicated before the limits run, matching canAddSkill() in the web
 * client. Visibility defaults at the database when omitted.
 */
export class ProfileStep3Dto {
  @Transform(({ value }) =>
    Array.isArray(value)
      ? [
          ...new Set(
            value
              .filter((skill): skill is string => typeof skill === 'string')
              .map((skill) => skill.trim().toLowerCase())
              .filter(Boolean),
          ),
        ]
      : value,
  )
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(PROFILE_LIMITS.SKILLS_MAX)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(PROFILE_LIMITS.SKILL_LENGTH_MAX, { each: true })
  skills?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(PROFILE_LIMITS.LANGUAGES_MAX)
  @ValidateNested({ each: true })
  @Type(() => LanguageEntryDto)
  languages?: LanguageEntryDto[];

  @Transform(trimOrNull)
  @IsOptional()
  @IsUrl({ protocols: ['http', 'https'], require_tld: true }, {
    message: 'Please enter a valid LinkedIn URL',
  })
  linkedin?: string | null;

  @Transform(trimOrNull)
  @IsOptional()
  @IsUrl({ protocols: ['http', 'https'], require_tld: true }, {
    message: 'Please enter a valid portfolio URL',
  })
  portfolio?: string | null;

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
}
