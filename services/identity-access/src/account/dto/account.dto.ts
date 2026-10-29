import { Transform } from 'class-transformer';
import { IsIn, IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

import {
  PASSWORD_PATTERN,
  REGISTRATION_MESSAGES,
} from '../../auth/registration/registration.constants';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export const CONTACT_CHANNELS = ['email', 'phone'] as const;
export type ContactChannel = (typeof CONTACT_CHANNELS)[number];

/** Change the password while signed in: the current password proves it is them. */
export class ChangePasswordDto {
  @IsString()
  @MaxLength(72)
  currentPassword!: string;

  @IsString()
  @Matches(PASSWORD_PATTERN, { message: REGISTRATION_MESSAGES.PASSWORD })
  newPassword!: string;
}

/**
 * Ask for a code to verify the current email or mobile (no `value`), or to
 * change it (`value` is the new one, and the password is needed).
 */
export class SendContactCodeDto {
  @IsIn(CONTACT_CHANNELS as unknown as string[])
  channel!: ContactChannel;

  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(150)
  value?: string;

  @IsOptional()
  @IsString()
  @MaxLength(72)
  password?: string;
}

export class VerifyContactDto {
  @IsIn(CONTACT_CHANNELS as unknown as string[])
  channel!: ContactChannel;

  @Matches(/^\d{6}$/, { message: 'Please enter the 6-digit verification code' })
  otp!: string;
}

const trimToUndefined = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
};

/** The name on the account, same shape as at sign-up (a single-word name is fine). */
export class UpdateNameDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter your first name' })
  @MaxLength(75)
  firstName!: string;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(75)
  lastName?: string;
}
