import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Validate,
  ValidationArguments,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';

import { REGISTRATION_MESSAGES } from '../registration/registration.constants';

import { isEmailOrUsername } from './email-or-username.validator';

const trimLower = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

// Same normalisation as sign-up: the address is stored lower-cased, so
// Asha@Gmail.com must find asha@gmail.com (users.email is case-sensitive).
const normaliseEmail = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

/**
 * Cross-field check on the whole DTO (via args.object): whatever combination
 * of fields arrived, the final identifier must be a valid email or username,
 * and at least one must have been sent. A property-level @Transform cannot
 * fold `email` into `identifier` - class-transformer only runs transforms for
 * keys that are present in the body - so the fold lives in the
 * loginIdentifier getter instead.
 */
@ValidatorConstraint({ name: 'loginIdentifier', async: false })
export class LoginIdentifierConstraint implements ValidatorConstraintInterface {
  validate(_password: unknown, args: ValidationArguments): boolean {
    const dto = args.object as LoginDto | undefined;
    return isEmailOrUsername(dto?.loginIdentifier);
  }

  defaultMessage(): string {
    return 'Please enter a valid email or username';
  }
}

/**
 * TC_AUTH_006 (M2-4-04): sign-in accepts an email or a username. New clients
 * send `identifier`; bodies that still send the old `email` field keep
 * working. One final value means one generic 401 - the response can never
 * differ between the two forms.
 */
export class LoginDto {
  @Transform(trimLower)
  @IsOptional()
  @IsString()
  identifier?: string;

  // Legacy field. Validated as an email when present; folded into
  // loginIdentifier below.
  @Transform(normaliseEmail)
  @IsOptional()
  @IsEmail({}, { message: REGISTRATION_MESSAGES.EMAIL })
  email?: string;

  @IsString()
  @IsNotEmpty()
  @Validate(LoginIdentifierConstraint)
  password!: string;

  @IsOptional()
  @IsBoolean()
  rememberMe?: boolean;

  /** The value every step of the login flow uses. */
  get loginIdentifier(): string {
    // A JSON body can carry a number or boolean here; IsString reports it, so
    // the getter must not throw while the other validators run.
    const raw: unknown = this.identifier ?? this.email ?? '';
    return (typeof raw === 'string' ? raw : '').trim().toLowerCase();
  }
}
