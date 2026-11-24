import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString } from 'class-validator';

import { IsEmailOrUsername } from './email-or-username.validator';

/**
 * M2-4-04 / TC_AUTH_016: starts password recovery. The identifier is the
 * email or the username; the code always goes to the account's email.
 */
export class ForgotPasswordDto {
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsString()
  @IsNotEmpty()
  @IsEmailOrUsername()
  identifier!: string;
}
