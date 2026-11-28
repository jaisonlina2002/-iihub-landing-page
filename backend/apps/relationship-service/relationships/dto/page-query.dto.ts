import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

import { CONNECTION_CATEGORIES, CONNECTION_SEARCH_MAX, type ConnectionCategory, type ConnectionSort } from '../connection-groups.query';

export class PageQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  cursor?: string;

  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}

export class PendingQueryDto extends PageQueryDto {
  @IsOptional()
  @IsIn(['incoming', 'outgoing'])
  direction?: 'incoming' | 'outgoing';
}

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** GET /api/relationships/connections/summary: an optional search. */
export class ConnectionsSummaryQueryDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(CONNECTION_SEARCH_MAX)
  q?: string;
}

/** GET /api/relationships/connections: a category or one shared group, a search and an order. */
export class ConnectionsQueryDto extends PageQueryDto {
  @IsOptional()
  @IsIn(CONNECTION_CATEGORIES as unknown as string[])
  category?: ConnectionCategory;

  /** A group key from the summary; needs its category. */
  @IsOptional()
  @IsString()
  @MaxLength(300)
  group?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(CONNECTION_SEARCH_MAX)
  q?: string;

  @IsOptional()
  @IsIn(['recent', 'name'])
  sort?: ConnectionSort;
}
