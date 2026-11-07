import { IsBoolean, IsInt, IsOptional, Max, Min } from 'class-validator';

export class UpdateNotificationPreferencesDto {
  @IsOptional()
  @IsBoolean()
  inApp?: boolean;

  @IsOptional()
  @IsBoolean()
  emailDigest?: boolean;

  @IsOptional()
  @IsBoolean()
  customJobs?: boolean;

  @IsOptional()
  @IsBoolean()
  customCity?: boolean;

  @IsOptional()
  @IsBoolean()
  customCollege?: boolean;

  @IsOptional()
  @IsBoolean()
  inAppLikes?: boolean;

  @IsOptional()
  @IsBoolean()
  inAppComments?: boolean;

  @IsOptional()
  @IsBoolean()
  inAppConnections?: boolean;

  @IsOptional()
  @IsBoolean()
  inAppFollowing?: boolean;

  @IsOptional()
  @IsBoolean()
  inAppWallet?: boolean;

  /** The hour the daily digest is sent, 0-23, Indian Standard Time. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(23)
  digestHour?: number;
}
