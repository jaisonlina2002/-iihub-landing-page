import { Equals, IsBoolean, IsInt, IsOptional, Max, Min } from 'class-validator';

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

  /** Show custom alert matches in the notification centre. */
  @IsOptional()
  @IsBoolean()
  inAppAlerts?: boolean;

  /** An email when credits are added. Its own choice, off until chosen. */
  @IsOptional()
  @IsBoolean()
  emailWalletTopup?: boolean;

  /** An email when credits are spent. Its own choice, off until chosen. */
  @IsOptional()
  @IsBoolean()
  emailWalletSpend?: boolean;

  /**
   * Account & Security notifications cannot be switched off, in the bell or by email.
   * The fields exist only so that an attempt is refused with a clear message instead of ignored.
   */
  @IsOptional()
  @Equals(true, { message: 'Account and security notifications cannot be turned off.' })
  accountSecurityInApp?: boolean;

  @IsOptional()
  @Equals(true, { message: 'Account and security emails cannot be turned off.' })
  accountSecurityEmail?: boolean;

  /** The hour the daily digest is sent, 0-23, Indian Standard Time. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(23)
  digestHour?: number;
}
