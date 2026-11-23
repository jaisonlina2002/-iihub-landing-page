import { BadRequestException, ConflictException } from '@nestjs/common';

/** The youngest age that may use I2HUB. Under 18 also needs a parent's consent (DPDP Act s.9). */
export const MIN_AGE = 13;
/** A date of birth older than this is a typing mistake. */
export const MAX_AGE_YEARS = 110;
/** Days after sign-up in which a date of birth can still be corrected by the person. */
export const DOB_EDIT_WINDOW_DAYS = 7;
const DAY_MS = 86_400_000;

/**
 * Reads "YYYY-MM-DD" as that calendar day (stored as a plain date, with no time
 * and no time zone). Refuses a day that does not exist, a day in the future, an
 * age over MAX_AGE_YEARS, and an age under MIN_AGE.
 */
export function parseDateOfBirth(input: string, now: Date = new Date()): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input);
  if (!match) throw new BadRequestException('Enter your date of birth as a valid date.');
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw new BadRequestException('Enter your date of birth as a valid date.');
  }
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  if (date.getTime() > today) throw new BadRequestException('Your date of birth cannot be in the future.');
  if (ageOn(date, now) > MAX_AGE_YEARS) throw new BadRequestException('Enter your date of birth as a valid date.');
  if (ageOn(date, now) < MIN_AGE) throw new BadRequestException(`You must be at least ${MIN_AGE} years old to use I2HUB.`);
  return date;
}

/** Whole years old on a day. */
export function ageOn(dateOfBirth: Date, now: Date = new Date()): number {
  let age = now.getUTCFullYear() - dateOfBirth.getUTCFullYear();
  const beforeBirthday =
    now.getUTCMonth() < dateOfBirth.getUTCMonth() ||
    (now.getUTCMonth() === dateOfBirth.getUTCMonth() && now.getUTCDate() < dateOfBirth.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age;
}

/** True only when the date of birth is known and the person is 18 or older. Unknown counts as not an adult. */
export function isAdult(dateOfBirth: Date | null | undefined, now: Date = new Date()): boolean {
  return dateOfBirth ? ageOn(dateOfBirth, now) >= 18 : false;
}

/** "YYYY-MM-DD" for the screens, or null. */
export function formatDateOfBirth(dateOfBirth: Date | null | undefined): string | null {
  return dateOfBirth ? dateOfBirth.toISOString().slice(0, 10) : null;
}

/**
 * The date of birth can be set by the person once, and corrected for a week after
 * the account was made (a typo while signing up). After that it is locked, so a
 * child cannot simply change it to become an adult; it is corrected through
 * support, as the person's right to correction.
 */
export function assertCanChangeDateOfBirth(
  current: { dateOfBirth: Date | null; createdAt: Date },
  next: Date,
  now: Date = new Date(),
): void {
  if (!current.dateOfBirth) return;
  if (current.dateOfBirth.getTime() === next.getTime()) return;
  if (now.getTime() - current.createdAt.getTime() <= DOB_EDIT_WINDOW_DAYS * DAY_MS) return;
  throw new ConflictException('Your date of birth is locked. Contact support to correct it.');
}
