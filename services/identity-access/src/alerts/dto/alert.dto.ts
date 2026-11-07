import { IsBoolean, IsObject, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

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
}

export class LookupQueryDto {
  @IsString()
  kind!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(60)
  q!: string;
}
