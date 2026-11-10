import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

import { LIST_MAX } from '../notifications.constants';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class ListNotificationsQueryDto {
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(64)
  cursor?: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? parseInt(value, 10) : value,
  )
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(LIST_MAX)
  limit?: number;
}

export class MarkReadDto {
  @IsUUID()
  notificationId!: string;
}
