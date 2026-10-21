import { Transform } from 'class-transformer';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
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

/** One education row (users.education / user_education). */
export class EducationEntryDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  institution!: string;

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

  // Absent for a current course of study.
  @IsOptional()
  @IsInt()
  @Min(YEAR_MIN)
  @Max(YEAR_MAX)
  endYear?: number;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(50)
  grade?: string;
}

/** One experience row (user_employment). */
export class ExperienceEntryDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  organisation!: string;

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

  // Absent for a current role ("now" in the UI).
  @IsOptional()
  @IsInt()
  @Min(YEAR_MIN)
  @Max(YEAR_MAX)
  endYear?: number;
}

/**
 * M2-4-05 step 2 (Background). Each block is optional and replaced wholesale
 * when present: the UI sends the full list it is showing. A block that is
 * hidden (persona unticked) is simply not sent, so its rows are kept.
 */
export class ProfileStep2Dto {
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
