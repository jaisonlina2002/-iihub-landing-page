import { Transform } from 'class-transformer';
import { Equals, IsOptional, Matches } from 'class-validator';

import { REGISTRATION_MESSAGES } from '../../registration/registration.constants';

// An empty mobile is the same as leaving it out (the field is optional).
const blankToUndefined = ({ value }: { value: unknown }) => {
  const trimmed = typeof value === 'string' ? value.trim() : value;
  return trimmed === '' ? undefined : trimmed;
};

/**
 * POST /api/auth/google/confirm - only what the person ADDS on the confirm
 * screen. Name and email are deliberately not accepted: Google proved them
 * and the server already holds them, so the client cannot make the account
 * for a different identity than the one that authenticated. Unknown
 * properties are rejected by the global ValidationPipe.
 */
export class GoogleConfirmDto {
  // 10-digit Indian mobile, same rule as sign-up. Optional here.
  @Transform(blankToUndefined)
  @IsOptional()
  @Matches(/^[6-9]\d{9}$/, { message: REGISTRATION_MESSAGES.MOBILE })
  mobile?: string;

  @Equals(true, { message: REGISTRATION_MESSAGES.TERMS })
  acceptTerms!: boolean;
}
