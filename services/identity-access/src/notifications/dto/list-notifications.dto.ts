import { IsOptional, IsString, MaxLength } from 'class-validator';

export class ListNotificationsDto {
  @IsOptional()
  unread?: string;

  /** Opaque keyset cursor from the previous page's nextCursor. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  cursor?: string;

  @IsOptional()
  limit?: string;
}
