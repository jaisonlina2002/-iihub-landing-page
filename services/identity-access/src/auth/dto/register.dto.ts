import { Transform } from 'class-transformer';
import {
  Equals,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

import { REGISTRATION_MESSAGES } from '../registration/registration.constants';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

// An empty last name is the same as omitting it (single-word names).
const trimToUndefined = ({ value }: { value: unknown }) => {
  const trimmed = trim({ value });
  return trimmed === '' ? undefined : trimmed;
};

/** Shared with the OTP DTOs so the same address always maps to the same key. */
export const normaliseEmail = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

/**
 * Individual sign-up only (M2-4-03). There is no accountRole: the old admin
 * sign-ups are retired (organisations and institutions have their own flows,
 * M2-4-06 / M2-5-02) and personas are chosen later in profile setup
 * (M2-4-05). Unknown properties are rejected by the global ValidationPipe.
 */
export class RegisterDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(75)
  firstName!: string;

  // users.last_name is nullable - a single-word name is valid.
  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(75)
  lastName?: string;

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

  // The T&C checkbox. Must be literally true - "true", 1 or a missing field
  // are all rejected.
  @Equals(true, { message: REGISTRATION_MESSAGES.TERMS })
  acceptTerms!: boolean;
}
