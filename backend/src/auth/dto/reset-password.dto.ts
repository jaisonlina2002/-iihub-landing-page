import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, Matches } from 'class-validator';

import { PASSWORD_PATTERN, REGISTRATION_MESSAGES } from '../registration/registration.constants';
import { IsEmailOrUsername } from './email-or-username.validator';

/**
 * M2-4-04 / TC_AUTH_016: completes password recovery with the emailed code
 * and the new password (same rules as sign-up). Field names match the web
 * client (frontend lib/api/auth.ts ResetPasswordPayload).
 */
export class ResetPasswordDto {
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsString()
  @IsNotEmpty()
  @IsEmailOrUsername()
  identifier!: string;

  @Matches(/^\d{6}$/, {
    message: 'Please enter the 6-digit verification code',
  })
  otp!: string;

  @IsString()
  @Matches(PASSWORD_PATTERN, { message: REGISTRATION_MESSAGES.PASSWORD })
  password!: string;
}
