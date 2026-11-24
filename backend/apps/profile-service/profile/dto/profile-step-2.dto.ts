import { Transform } from 'class-transformer';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

import {
  EDUCATION_LEVELS,
  PROFILE_LIMITS,
} from '../profile.constants';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

const trimToUndefined = ({ value }: { value: unknown }) => {
  const trimmed = trim({ value });
  return trimmed === '' ? undefined : trimmed;
};

const lower = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

const YEAR_MIN = 1950;
const YEAR_MAX = 2100;
const MONTH_MIN = 1;
const MONTH_MAX = 12;

/** One education row (users.education / user_education). */
export class EducationEntryDto {
  @IsOptional()
  @IsUUID()
  id?: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  institution!: string;

  /** The institution's I2Hub page, when picked from the list (LinkedIn-style link). */
  @IsOptional()
  @IsUUID()
  institutionId?: string | null;

  @Transform(lower)
  @IsIn(EDUCATION_LEVELS as unknown as string[], {
    message: `Level must be one of: ${EDUCATION_LEVELS.join(', ')}`,
  })
  level!: string;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(300)
  degree?: string;

  @IsOptional()
  @IsInt()
  @Min(YEAR_MIN)
  @Max(YEAR_MAX)
  startYear?: number;

  // 1-12. Optional: a person may know only the year.
  @IsOptional()
  @IsInt()
  @Min(MONTH_MIN)
  @Max(MONTH_MAX)
  startMonth?: number;

  // Absent for a current course of study.
  @IsOptional()
  @IsInt()
  @Min(YEAR_MIN)
  @Max(YEAR_MAX)
  endYear?: number;

  @IsOptional()
  @IsInt()
  @Min(MONTH_MIN)
  @Max(MONTH_MAX)
  endMonth?: number;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(50)
  grade?: string;
}

/** One experience row (user_employment). */
/** One project under an experience row (user_employment.projects JSONB). */
export class ExperienceProjectDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  projectName!: string;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  projectRole?: string;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(200)
  techStack?: string;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  projectDescription?: string;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(500)
  projectUrl?: string;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(500)
  githubUrl?: string;
}

export class ExperienceEntryDto {
  @IsOptional()
  @IsUUID()
  id?: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  organisation!: string;

  /** The organisation's I2Hub page, when picked from the list. At most one of the two. */
  @IsOptional()
  @IsUUID()
  organizationId?: string | null;

  /** An institution's page, for working at a college or research institute. */
  @IsOptional()
  @IsUUID()
  institutionId?: string | null;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  title!: string;

  @IsOptional()
  @IsInt()
  @Min(YEAR_MIN)
  @Max(YEAR_MAX)
  startYear?: number;

  @IsOptional()
  @IsInt()
  @Min(MONTH_MIN)
  @Max(MONTH_MAX)
  startMonth?: number;

  // Projects worked on at this organisation (stored as JSONB).
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => ExperienceProjectDto)
  projects?: ExperienceProjectDto[];

  // Absent for a current role ("Present" in the UI).
  @IsOptional()
  @IsInt()
  @Min(YEAR_MIN)
  @Max(YEAR_MAX)
  endYear?: number;

  @IsOptional()
  @IsInt()
  @Min(MONTH_MIN)
  @Max(MONTH_MAX)
  endMonth?: number;
}

/**
 * Step 2 (Background): legacy requests replace present blocks. preserveIds
 * keeps matching owned rows; appendOnly adds new rows without replacing
 * existing entries. An absent block is left untouched.
 */
export class ProfileStep2Dto {
  /** Opt in to preserving the identifiers of entries included in the request. */
  @IsOptional()
  @IsBoolean()
  preserveIds?: boolean;

  /** Add new entries without replacing or editing existing rows. */
  @IsOptional()
  @IsBoolean()
  appendOnly?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(PROFILE_LIMITS.EDUCATION_ENTRIES_MAX)
  @ValidateNested({ each: true })
  @Type(() => EducationEntryDto)
  education?: EducationEntryDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(PROFILE_LIMITS.EXPERIENCE_ENTRIES_MAX)
  @ValidateNested({ each: true })
  @Type(() => ExperienceEntryDto)
  experience?: ExperienceEntryDto[];
}
