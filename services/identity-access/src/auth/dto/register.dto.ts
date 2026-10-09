import { Transform } from 'class-transformer';
import {
  Equals,
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

import {
  ACCOUNT_ROLES,
  type AccountRole,
  REGISTRATION_MESSAGES,
} from '../registration/registration.constants';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** Shared with the OTP DTOs so the same address always maps to the same key. */
export const normaliseEmail = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export class RegisterDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  fullName!: string;

  // Lower-cased so Foo@x.com and foo@x.com cannot become two accounts - the
  // unique index on users.email is case-sensitive.
  @Transform(normaliseEmail)
  @IsEmail({}, { message: REGISTRATION_MESSAGES.EMAIL })
  @MaxLength(150)
  email!: string;

  // 10-digit Indian mobile: starts 6-9, digits only, no country code.
  @Transform(trim)
  @Matches(/^[6-9]\d{9}$/, { message: REGISTRATION_MESSAGES.MOBILE })
  mobile!: string;

  // 72 is bcrypt's limit - anything longer would be silently truncated, so
  // two different passwords could hash the same.
  @IsString()
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d\s]).{8,72}$/, {
    message: REGISTRATION_MESSAGES.PASSWORD,
  })
  password!: string;

  @IsIn(ACCOUNT_ROLES, { message: REGISTRATION_MESSAGES.ROLE })
  accountRole!: AccountRole;

  // The T&C checkbox. Must be literally true - "true", 1 or a missing field
  // are all rejected.
  @Equals(true, { message: REGISTRATION_MESSAGES.TERMS })
  acceptTerms!: boolean;
}
