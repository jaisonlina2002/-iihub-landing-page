import { Transform, Type } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

import {
  DECISION_ACTIONS,
  ORG_KINDS,
  ORG_REVIEW_STATUSES,
} from '../platform.constants';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class PlatformLoginDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(150)
  email!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  password!: string;
}

export class OrganisationDecisionDto {
  @IsIn([...DECISION_ACTIONS])
  action!: (typeof DECISION_ACTIONS)[number];

  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}

export class ListOrganisationsQueryDto {
  @IsOptional()
  @IsIn([...ORG_REVIEW_STATUSES])
  status?: (typeof ORG_REVIEW_STATUSES)[number];

  @IsOptional()
  @IsIn([...ORG_KINDS])
  kind?: (typeof ORG_KINDS)[number];

  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(1)
  page?: number;

  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}
