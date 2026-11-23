/**
 * Client-side validation for the registration form.
 *
 * The rules come from AC-01.1 (Student Self-Registration) in the Master
 * Development Document:
 *
 *   "Given a visitor on the registration page with valid email, 10-digit
 *    Indian mobile, strong password (min 8 chars, upper/lower/digit/special),
 *    and T&C accepted."
 *
 * Everything here is pure — no React, no network, no side effects — so the
 * form, Jest and any future API layer share one set of rules.
 *
 * Note: `feature/auth-screen` carries a sibling module (`validation/auth.ts`)
 * with the same email / mobile / password rules. They are kept separate so
 * this branch holds only the signup work; fold the two together when the
 * branches are merged.
 */

/**
 * Everything the registration form collects.
 *
 * The API takes `firstName` (required) and `lastName` (optional) as two
 * separate fields, so they are stored separately here too.
 */
export interface SignupValues {
  firstName: string;
  /** Optional - an empty string means "not given". */
  lastName: string;
  email: string;
  mobile: string;
  password: string;
  confirmPassword: string;
  terms: boolean;
}

/** Fields that can hold an error. */
export type SignupField = keyof SignupValues;

/** Errors keyed by field. `{}` means "the form is valid". */
export type SignupErrors = Partial<Record<SignupField, string>>;

/** Spec: "min 8 characters". */
export const PASSWORD_MIN_LENGTH = 8;

/** Spec: "10-digit Indian mobile". */
export const MOBILE_LENGTH = 10;

/** Longest full name we accept, so a paste bomb cannot bloat the request. */
export const FULL_NAME_MAX_LENGTH = 60;

/**
 * Longest first or last name we accept. Same ceiling the single full-name
 * box used to have. Confirm the real limit with the backend (RegisterDto).
 */
export const NAME_PART_MAX_LENGTH = 60;

/** Used whenever we cannot (or must not) explain the real cause. */
export const GENERIC_ERROR_MESSAGE = 'Something went wrong. Please try again.';

/**
 * Email pattern from the HTML5 / W3C "valid email" definition — RFC 5322
 * minus the corner cases that cannot be written in a single line.
 */
const EMAIL_PATTERN =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;

/** Exactly 10 digits, starting with 6-9 (Indian mobile numbers). */
const MOBILE_PATTERN = /^[6-9]\d{9}$/;

/**
 * True when the name holds a letter. Any non-ASCII character counts too, so
 * José, मीरा and 李明 all pass while `123` and `!!!` do not.
 *
 * Deliberately avoids `\p{L}` with the `u` flag — the project compiles with
 * an ES5 target, which rejects that flag on a regular-expression literal.
 */
function hasLetter(value: string): boolean {
  return /[A-Za-z]/.test(value) || /[^\x00-\x7F]/.test(value);
}

/**
 * Returns the message to show, or `undefined` when the value is acceptable.
 *
 * No longer used by the form (it now collects first and last name
 * separately); kept so any other module importing it keeps compiling.
 */
export function validateFullName(fullName: string): string | undefined {
  const value = fullName.trim();

  if (!value) return 'Please enter your full name.';
  if (value.length < 2) return 'That name looks too short.';
  if (value.length > FULL_NAME_MAX_LENGTH) {
    return `A name can be at most ${FULL_NAME_MAX_LENGTH} characters.`;
  }
  if (!hasLetter(value)) return 'A name must contain at least one letter.';
  if (/\d/.test(value)) return 'A name cannot contain numbers.';

  return undefined;
}

/** Shortest accepted value for each half of the name. */
const MIN_LENGTH = { 'First name': 2, 'Last name': 1 } as const;

/**
 * Validates ONE half of the name on the Personal Information step.
 *
 * Returns a message tagged with the box it belongs to, so each field can
 * show its own error. A letter is required, no digits, and at most
 * `NAME_PART_MAX_LENGTH`. A first name needs at least two characters; a last
 * name may be a single letter (an initial, as in "Arjun S"), because the last
 * name is optional and the server accepts one letter.
 */
export function validateNamePart(
  value: string,
  label: 'First name' | 'Last name'
): string | undefined {
  const trimmed = value.trim();

  if (!trimmed) return `${label} is required.`;
  if (trimmed.length < MIN_LENGTH[label]) return `${label} looks too short.`;
  if (trimmed.length > NAME_PART_MAX_LENGTH) {
    return `${label} can be at most ${NAME_PART_MAX_LENGTH} characters.`;
  }
  if (!hasLetter(trimmed)) return `${label} must contain at least one letter.`;
  if (/\d/.test(trimmed)) return `${label} cannot contain numbers.`;

  return undefined;
}

export function validateEmail(email: string): string | undefined {
  const value = email.trim();

  if (!value) return 'Email is required.';
  if (!EMAIL_PATTERN.test(value)) return 'Enter a valid email address.';

  return undefined;
}

/** Accepts `9876543210` as well as `98765 43210` / `98765-43210`. */
export function validateMobile(mobile: string): string | undefined {
  const value = mobile.replace(/[\s-]/g, '');

  if (!value) return 'Mobile number is required.';
  if (!/^\d+$/.test(value)) return 'A mobile number contains digits only.';
  if (value.length !== MOBILE_LENGTH) {
    return `Enter a ${MOBILE_LENGTH}-digit mobile number.`;
  }
  if (!MOBILE_PATTERN.test(value)) {
    return 'Indian mobile numbers start with 6, 7, 8 or 9.';
  }

  return undefined;
}

/** Checks the complexity rules in the order the spec lists them. */
export function validatePassword(password: string): string | undefined {
  if (!password) return 'Password is required.';
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`;
  }
  if (!/[a-z]/.test(password)) return 'Add at least one lowercase letter.';
  if (!/[A-Z]/.test(password)) return 'Add at least one uppercase letter.';
  if (!/\d/.test(password)) return 'Add at least one digit.';
  if (!/[^A-Za-z0-9]/.test(password)) {
    return 'Add at least one special character.';
  }

  return undefined;
}

/** The confirmation box exists to catch a typo, so it only has to match. */
export function validateConfirmPassword(
  password: string,
  confirmPassword: string
): string | undefined {
  if (!confirmPassword) return 'Please re-enter your password.';
  if (password !== confirmPassword) return 'Passwords do not match.';

  return undefined;
}

/** AC-01.1: the form is only valid once T&C is ticked. */
export function validateTerms(accepted: boolean): string | undefined {
  return accepted ? undefined : 'Please accept the Terms & Conditions.';
}

/** Validates every registration field. `{}` means the form is valid. */
export function validateSignup(values: SignupValues): SignupErrors {
  const errors: SignupErrors = {};

  const firstName = validateNamePart(values.firstName, 'First name');
  if (firstName) errors.firstName = firstName;

  // Last name is optional: only check it when something was typed.
  if (values.lastName.trim() !== '') {
    const lastName = validateNamePart(values.lastName, 'Last name');
    if (lastName) errors.lastName = lastName;
  }

  const email = validateEmail(values.email);
  if (email) errors.email = email;

  const mobile = validateMobile(values.mobile);
  if (mobile) errors.mobile = mobile;

  const password = validatePassword(values.password);
  if (password) errors.password = password;

  const confirmPassword = validateConfirmPassword(
    values.password,
    values.confirmPassword
  );
  if (confirmPassword) errors.confirmPassword = confirmPassword;

  const terms = validateTerms(values.terms);
  if (terms) errors.terms = terms;

  return errors;
}

/** True when a validation result holds at least one error. */
export function hasErrors(errors: SignupErrors): boolean {
  return Object.keys(errors).length > 0;
}

/** The five conditions AC-01.1 requires of a password. */
export interface PasswordChecks {
  length: boolean;
  lower: boolean;
  upper: boolean;
  digit: boolean;
  special: boolean;
}

/** How strong a password currently is, for the live strength meter. */
export interface PasswordStrength {
  checks: PasswordChecks;
  /** How many of the five conditions are met, 0-5. */
  score: number;
  /** Score bucketed to 0-4 so the view can pick a colour. */
  level: 0 | 1 | 2 | 3 | 4;
  label: string;
}

const STRENGTH_LABELS = ['Too weak', 'Weak', 'Fair', 'Good', 'Strong'];

/**
 * Scores a password without ever deciding whether it is *acceptable* —
 * `validatePassword` owns that. This only drives the meter.
 */
export function passwordStrength(password: string): PasswordStrength {
  const checks: PasswordChecks = {
    length: password.length >= PASSWORD_MIN_LENGTH,
    lower: /[a-z]/.test(password),
    upper: /[A-Z]/.test(password),
    digit: /\d/.test(password),
    special: /[^A-Za-z0-9]/.test(password),
  };

  const score =
    Number(checks.length) +
    Number(checks.lower) +
    Number(checks.upper) +
    Number(checks.digit) +
    Number(checks.special);

  const level: 0 | 1 | 2 | 3 | 4 =
    score <= 1 ? 0 : score === 2 ? 1 : score === 3 ? 2 : score === 4 ? 3 : 4;

  return { checks, score, level, label: STRENGTH_LABELS[level] };
}

/**
 * HTTP statuses mapped to wording that is safe for a user to read.
 *
 * This allow-list is the ONLY source of error text — anything not listed
 * falls through to `GENERIC_ERROR_MESSAGE`.
 */
const SAFE_STATUS_MESSAGES: Readonly<Record<number, string | undefined>> = {
  400: 'Please check the details you entered.',
  409: 'An account with this email address already exists.',
  422: 'Please check the details you entered.',
  429: 'Too many attempts. Please wait a moment and try again.',
};

/** Reads the status from a `Response`, an `ApiError` or an axios error. */
function readStatus(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined;

  const direct = (error as { status?: unknown }).status;
  if (typeof direct === 'number' && direct >= 400 && direct < 600) {
    return direct;
  }

  const nested = (error as { response?: { status?: unknown } }).response
    ?.status;
  if (typeof nested === 'number' && nested >= 400 && nested < 600) {
    return nested;
  }

  return undefined;
}

/**
 * Turns any failure from `onSubmit` into a message safe to show a user.
 *
 * It never forwards `error.message`, a stack trace or a response body —
 * the status is looked up in the allow-list above and everything else
 * collapses to `GENERIC_ERROR_MESSAGE`. Safe by construction.
 */
export function sanitizeErrorMessage(error: unknown): string {
  const status = readStatus(error);
  if (status === undefined) return GENERIC_ERROR_MESSAGE;

  return SAFE_STATUS_MESSAGES[status] ?? GENERIC_ERROR_MESSAGE;
}