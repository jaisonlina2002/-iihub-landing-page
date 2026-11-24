import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

/** Types the list can be narrowed to (the announcement banner reads only these). */
export const LISTABLE_TYPES = ['college_announcement'] as const;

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

  /** Only this type (an allow-list, each backed by an index). */
  @IsOptional()
  @IsIn(LISTABLE_TYPES as unknown as string[])
  type?: string;
}
