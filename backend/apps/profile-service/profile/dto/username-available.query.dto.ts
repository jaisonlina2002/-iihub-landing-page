import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, Matches } from 'class-validator';

import { USERNAME_PATTERN } from '../../../identity-service/auth/dto/email-or-username.validator';
import { PROFILE_MESSAGES } from '../profile.constants';

/** M2-4-05: the live "Available / Taken" check behind step 1. */
export class UsernameAvailableQueryDto {
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsString()
  @IsNotEmpty()
  @Matches(USERNAME_PATTERN, { message: PROFILE_MESSAGES.USERNAME_FORMAT })
  username!: string;
}
