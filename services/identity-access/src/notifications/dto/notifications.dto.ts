import { Transform } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

import { LIST_MAX } from '../notifications.constants';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class ListNotificationsQueryDto {
  @Transform(trim)
  @IsOptional()
  @IsString()
  // A real cursor is ~67 characters (base64url of "<epoch ms>|<uuid>"); the
  // old 64 cap rejected every page after the first.
  @MaxLength(96)
  cursor?: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? parseInt(value, 10) : value,
  )
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(LIST_MAX)
  limit?: number;

  /**
   * `unread=true` keeps only unread rows (the Unread tab). Only the literal
   * strings "true" / "false" are accepted; anything else is a 400.
   */
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsOptional()
  @IsBoolean()
  unread?: boolean;
}

export class MarkReadDto {
  @IsUUID()
  notificationId!: string;
}
