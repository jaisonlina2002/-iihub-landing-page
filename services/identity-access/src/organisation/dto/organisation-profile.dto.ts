import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

import { FOUNDED_YEAR_MIN, SIZE_BANDS } from '../organisation.constants';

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

  // ---- company only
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
  accreditation?: string | null;
}
