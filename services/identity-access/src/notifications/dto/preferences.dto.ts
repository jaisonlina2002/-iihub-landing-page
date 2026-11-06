import { IsBoolean, IsOptional } from 'class-validator';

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
}