import { Transform } from 'class-transformer';
import {
  Equals,
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

import {
  INSTITUTION_FORM_TYPES,
  ORGANISATION_FORM_TYPES,
} from '../registration/org-registration.constants';
import { PASSWORD_PATTERN, REGISTRATION_MESSAGES } from '../registration/registration.constants';
import { normaliseEmail } from './register.dto';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

// An empty website is the same as leaving it out.
const trimToUndefined = ({ value }: { value: unknown }) => {
  const trimmed = trim({ value });
  return trimmed === '' ? undefined : trimmed;
};

/**
 * M2-4-06: organisation sign-up (POST /api/auth/org/register). Field names
 * match the web client (frontend/web/src/features/organization/api/org.ts). The email is the
 * organisation's work address: its domain becomes the organisation's domain,
 * and free-mail domains are refused by the service. Unknown properties are
 * rejected by the global ValidationPipe.
 */
export class OrgRegisterDto {
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  organisationName!: string;

  // Institution types share this form: the service stores them as an
  // institution (its own table) instead of an organisation (M2-5-02).
  @IsIn([...ORGANISATION_FORM_TYPES, ...INSTITUTION_FORM_TYPES])
  organisationType!:
    | (typeof ORGANISATION_FORM_TYPES)[number]
    | (typeof INSTITUTION_FORM_TYPES)[number];

  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  contactPersonName!: string;

  // Stored on org_members.designation (varchar 100).
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  designation!: string;

  @Transform(normaliseEmail)
  @IsEmail({}, { message: REGISTRATION_MESSAGES.EMAIL })
  @MaxLength(150)
  email!: string;

  @Transform(trim)
  @Matches(/^[6-9]\d{9}$/, { message: REGISTRATION_MESSAGES.MOBILE })
  mobile!: string;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsUrl({ require_protocol: true, protocols: ['http', 'https'] })
  @MaxLength(255)
  website?: string;

  @IsString()
  @IsNotEmpty()
  @Matches(PASSWORD_PATTERN, { message: REGISTRATION_MESSAGES.PASSWORD })
  password!: string;

  @Equals(true, { message: REGISTRATION_MESSAGES.TERMS })
  acceptTerms!: boolean;
}
