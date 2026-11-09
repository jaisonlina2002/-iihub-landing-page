import { Transform } from 'class-transformer';
import { IsBoolean, IsInt, IsObject, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';

/** The conditions are checked by parseConditions(), which knows every allowed key and limit. */
export class CreateAlertDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name!: string;

  @IsObject()
  conditions!: Record<string, unknown>;

  @IsOptional()
  @IsBoolean()
  bell?: boolean;

  @IsOptional()
  @IsBoolean()
  email?: boolean;

  /** What the person typed, kept so it can be shown again when they edit. */
  @IsOptional()
  @IsString()
  @MaxLength(300)
  originalQuery?: string;
}

export class ParseAlertDto {
  @IsString()
  @MaxLength(400)
  text!: string;
}

export class HistoryQueryDto {
  @IsOptional()
  @IsUUID()
  ruleId?: string;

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

export class UpdateAlertDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name?: string;

  @IsOptional()
  @IsObject()
  conditions?: Record<string, unknown>;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsBoolean()
  bell?: boolean;

  @IsOptional()
  @IsBoolean()
  email?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  originalQuery?: string;
}

export class LookupQueryDto {
  @IsString()
  kind!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(60)
  q!: string;
}
