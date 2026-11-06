import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

import {
  BUSINESS_MODELS,
  FOUNDED_YEAR_MIN,
  FUNDING_STAGES,
  SIZE_BANDS,
} from '../organisation.constants';

const currentYear = () => new Date().getUTCFullYear();

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

// An empty string clears the field; undefined leaves it as it is.
const trimOrNull = ({ value }: { value: unknown }) => {
  const trimmed = trim({ value });
  return trimmed === '' ? null : trimmed;
};

const URL_OPTIONS = { require_protocol: true, protocols: ['http', 'https'] };

/**
 * The organisation / institution profile. One shape for both kinds: the
 * service refuses fields that do not apply to the caller's kind, so a company
 * cannot set an accreditation and an institute cannot set a tagline.
 */
export class OrganisationProfileDto {
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  about?: string | null;

  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  city?: string | null;

  @Transform(trimOrNull)
  @IsOptional()
  @IsUrl(URL_OPTIONS)
  @MaxLength(255)
  website?: string | null;

  @Transform(trimOrNull)
  @IsOptional()
  @IsUrl(URL_OPTIONS)
  @MaxLength(255)
  linkedinUrl?: string | null;

  @Transform(trimOrNull)
  @IsOptional()
  @IsEmail()
  @MaxLength(150)
  contactEmail?: string | null;

  /** Why it exists, in a few lines. */
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(500)
  mission?: string | null;

  /** Products and services (company) or programmes and courses (institute). */
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  offerings?: string | null;

  @Transform(trimOrNull)
  @IsOptional()
  @Matches(/^\d{6}$/, { message: 'PIN code must be 6 digits' })
  pincode?: string | null;

  @Transform(trimOrNull)
  @IsOptional()
  @Matches(/^[6-9]\d{9}$/, { message: 'Contact phone must be a 10-digit Indian mobile number' })
  contactPhone?: string | null;

  @Transform(trimOrNull)
  @IsOptional()
  @IsUrl(URL_OPTIONS)
  @MaxLength(255)
  twitterUrl?: string | null;

  @Transform(trimOrNull)
  @IsOptional()
  @IsUrl(URL_OPTIONS)
  @MaxLength(255)
  instagramUrl?: string | null;

  @Transform(trimOrNull)
  @IsOptional()
  @IsUrl(URL_OPTIONS)
  @MaxLength(255)
  youtubeUrl?: string | null;

  /** Careers page for a company, admissions page for an institute. */
  @Transform(trimOrNull)
  @IsOptional()
  @IsUrl(URL_OPTIONS)
  @MaxLength(255)
  applyUrl?: string | null;

  // ---- company only
  @Transform(trimOrNull)
  @IsOptional()
  @IsIn([...FUNDING_STAGES])
  fundingStage?: string | null;

  @Transform(trimOrNull)
  @IsOptional()
  @IsIn([...BUSINESS_MODELS])
  businessModel?: string | null;

  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(300)
  tagline?: string | null;

  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  industry?: string | null;

  @Transform(trimOrNull)
  @IsOptional()
  @IsIn([...SIZE_BANDS])
  sizeBand?: string | null;

  @IsOptional()
  @IsInt()
  @Min(FOUNDED_YEAR_MIN)
  @Max(currentYear())
  foundedYear?: number | null;

  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  address?: string | null;

  // ---- institute only
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  state?: string | null;

  @IsOptional()
  @IsInt()
  @Min(FOUNDED_YEAR_MIN)
  @Max(currentYear())
  establishedYear?: number | null;

  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  affiliation?: string | null;

  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(150)
  accreditation?: string | null;
}
