import { IsOptional } from 'class-validator';

export class ListNotificationsDto {
  @IsOptional()
  unread?: string;

  @IsOptional()
  page?: string;

  @IsOptional()
  limit?: string;

  @IsOptional()
  pageSize?: string;
}