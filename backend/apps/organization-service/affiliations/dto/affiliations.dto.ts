import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

import { PEOPLE_MAX } from '../affiliations.service';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const toInt = ({ value }: { value: unknown }) => (typeof value === 'string' ? Number.parseInt(value, 10) : value);

/** GET /api/affiliations/pages?q=&kind= - the profile picker. */
export class SearchPagesQueryDto {
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  q!: string;

  @IsOptional()
  @IsIn(['organization', 'institution'])
  kind?: 'organization' | 'institution';
}

/** Keyset paging for the People lists. */
export class PeopleQueryDto {
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(128)
  cursor?: string;

  @Transform(toInt)
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(PEOPLE_MAX)
  limit?: number;
}
