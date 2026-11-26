import { Transform } from 'class-transformer';
import { IsEmail, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

const trimLower = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

/** POST /api/account/emails - a secondary address to add and prove. */
export class AddEmailDto {
  @Transform(trimLower)
  @IsEmail({}, { message: 'Enter a valid email address.' })
  @MaxLength(150)
  email!: string;
}

/** POST /api/account/emails/:id/verify - the 6-digit code sent to that address. */
export class VerifyEmailDto {
  @Matches(/^\d{6}$/, { message: 'Please enter the 6-digit verification code' })
  code!: string;
}

/** POST /api/account/emails/:id/primary - the current password, re-asked. */
export class MakePrimaryEmailDto {
  @IsOptional()
  @IsString()
  @MaxLength(72)
  password?: string;
}
