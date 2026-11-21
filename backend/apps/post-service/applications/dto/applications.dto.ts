import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

import { ADMIN_SETTABLE } from '../applications.constants';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateApplicationDto {
  @IsUUID()
  postId!: string;

  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}

export class SetApplicationStatusDto {
  @IsString()
  @IsIn(ADMIN_SETTABLE as readonly string[])
  status!: string;
}
