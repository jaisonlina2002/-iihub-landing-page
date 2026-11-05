import { Transform } from 'class-transformer';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

import {
  LANGUAGE_LEVEL_MAX,
  PROFILE_LIMITS,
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

/** One certification row (users.certifications JSON: [{ name, issuer, year, credential_url }]). */
export class CertificationEntryDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Each certification needs a name' })
  @MaxLength(PROFILE_LIMITS.CERTIFICATION_NAME_MAX)
  name!: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Each certification needs the organisation that issued it' })
  @MaxLength(PROFILE_LIMITS.CERTIFICATION_ISSUER_MAX)
  issuer!: string;

  /** The year it was awarded; left out when the person does not know it. */
  @IsOptional()
  @IsInt()
  @Min(PROFILE_LIMITS.CERTIFICATION_YEAR_MIN)
  @Max(PROFILE_LIMITS.CERTIFICATION_YEAR_MAX)
  year?: number;

  /** A link to verify it. Empty means none. Web links only, so nothing else can be stored. */
  @Transform(trimOrNull)
  @IsOptional()
  @IsUrl({ protocols: ['http', 'https'], require_tld: true }, {
    message: 'Please enter a valid credential link',
  })
  @MaxLength(PROFILE_LIMITS.CERTIFICATION_URL_MAX)
  credentialUrl?: string | null;
}

/**
 * M2-4-05 step 3 (Show your work). Skills are trimmed, inner runs of spaces
 * are collapsed, and duplicates are dropped without regard to case - but the
 * spelling the person typed (AutoCAD, CNC, CFD) is kept for display. Search
 * and matching are case-insensitive, so lower-casing is not needed here.
 */
const normaliseSkills = ({ value }: { value: unknown }) => {
  if (!Array.isArray(value)) return value;

  const seen = new Set<string>();
  const skills: string[] = [];
  for (const raw of value) {
    if (typeof raw !== 'string') continue;
    const name = raw.trim().replace(/\s+/g, ' ');
    const key = name.toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    skills.push(name);
  }
  return skills;
};

export class ProfileStep3Dto {
  @Transform(normaliseSkills)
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

  /** The whole list, replacing the saved one; an empty list clears it. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(PROFILE_LIMITS.CERTIFICATIONS_MAX)
  @ValidateNested({ each: true })
  @Type(() => CertificationEntryDto)
  certifications?: CertificationEntryDto[];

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
}
