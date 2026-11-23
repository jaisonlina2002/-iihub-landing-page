import { Transform } from 'class-transformer';
import { IsNotEmpty, IsOptional, IsString, Validate } from 'class-validator';

import { LoginIdentifierConstraint } from './login.dto';

const trimLower = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

/**
 * M2-4-06: organisation sign-in. The web client (frontend/web/src/features/organization/api/org.ts)
 * posts whatever the person typed - an official email OR a username - in a
 * field called `email`, so unlike LoginDto this `email` is not required to be
 * an email. One final value (email or username, checked by
 * LoginIdentifierConstraint) feeds every step, and the answer never says
 * which half was wrong.
 */
export class OrgLoginDto {
  @Transform(trimLower)
  @IsOptional()
  @IsString()
  identifier?: string;

  @Transform(trimLower)
  @IsOptional()
  @IsString()
  email?: string;

  @IsString()
  @IsNotEmpty()
  @Validate(LoginIdentifierConstraint)
  password!: string;

  /** The value every step of the login flow uses. */
  get loginIdentifier(): string {
    // A JSON body can carry a number or boolean here; IsString reports it, so
    // the getter must not throw while the other validators run.
    const raw: unknown = this.identifier ?? this.email ?? '';
    return (typeof raw === 'string' ? raw : '').trim().toLowerCase();
  }
}
