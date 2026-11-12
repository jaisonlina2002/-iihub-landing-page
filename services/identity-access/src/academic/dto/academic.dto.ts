import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';

import { COURSE_DURATIONS, COURSE_TYPES } from '../academic.constants';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

// Codes are stored upper-case; typed 'cse' and 'CSE' are the same department.
const upperTrim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

export class CreateDepartmentDto {
  @Transform(upperTrim)
  @IsString()
  @MaxLength(20)
  @Matches(/^[A-Z][A-Z0-9-]{0,19}$/, {
    message: 'Use letters, digits and hyphens; start with a letter.',
  })
  code!: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;
}

/** All fields optional; an omitted field stays as it is. */
export class UpdateDepartmentDto {
  @Transform(upperTrim)
  @IsOptional()
  @IsString()
  @MaxLength(20)
  @Matches(/^[A-Z][A-Z0-9-]{0,19}$/, {
    message: 'Use letters, digits and hyphens; start with a letter.',
  })
  code?: string;

  @Transform(trim)
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name?: string;
}

export class CreateCourseDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @IsString()
  @IsIn(COURSE_TYPES as readonly string[])
  type!: string;

  @IsString()
  @IsIn(COURSE_DURATIONS as readonly string[])
  duration!: string;

  /** Omit or null for an institution-wide programme; a uuid links a department. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsUUID()
  departmentId?: string | null;
}

export class UpdateCourseDto {
  @Transform(trim)
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @IsIn(COURSE_TYPES as readonly string[])
  type?: string;

  @IsOptional()
  @IsString()
  @IsIn(COURSE_DURATIONS as readonly string[])
  duration?: string;

  /**
   * Omit to leave the link as it is; null clears it (institution-wide);
   * a uuid re-links to another department of this institution.
   */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsUUID()
  departmentId?: string | null;
}
