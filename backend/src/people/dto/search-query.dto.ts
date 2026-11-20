import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class SuggestQueryDto {
  @IsString()
  @MaxLength(200)
  q!: string;
}

export class SearchQueryDto extends SuggestQueryDto {
  @IsOptional()
  @IsIn(['people', 'posts', 'orgs'])
  kind?: 'people' | 'posts' | 'orgs';

  @IsOptional()
  @IsString()
  @MaxLength(80)
  school?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  org?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  cursor?: string;

  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  @Max(30)
  limit?: number;
}
