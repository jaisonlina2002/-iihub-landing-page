/**
 * Client-side validation for the auth forms, plus the sanitizer that keeps
 * internal error details away from the user.
 *
 * Rules come from the task spec and the Master Development Document:
 *
 *  - AC-01.1 Self-Registration: valid email, 10-digit Indian mobile, a
 *    strong password (min 8 chars with upper/lower/digit/special) and the
 *    Terms & Conditions checkbox accepted.
 *  - AC-01.2 OTP Verification: a 6-digit code.
 *
 * Everything here is pure — no React, no network, no side effects — so the
 * pages, Jest and the API layer can all share one set of rules.
 */

/** Every field the auth forms can contain. */
export type AuthField =
  | 'email'
  | 'password'
  | 'fullName'
  | 'mobile'
  | 'otp'
  | 'terms';

/** Errors keyed by field. An empty object (`{}`) means "valid". */
export type AuthErrors = Partial<Record<AuthField, string>>;

/** Minimum password length (spec: "min 8 characters"). */
export const PASSWORD_MIN_LENGTH = 8;

/** Length of the OTP we send and expect back (spec: "6-digit"). */
export const OTP_LENGTH = 6;

/** An Indian mobile number is exactly 10 digits. */
export const MOBILE_LENGTH = 10;

/** Used whenever we cannot (or must not) explain the real cause. */
export const GENERIC_ERROR_MESSAGE = 'Something went wrong. Please try again.';

/**
 * Email pattern from the HTML5 / W3C "valid email" definition, which
 * follows RFC 5322 and RFC 3696 without attempting every corner case of
 * the full standard (those variants are famously unencodable in one line).
 */
const EMAIL_PATTERN =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;

/** Exactly 10 digits, starting with 6-9 (Indian mobile numbers). */
const MOBILE_PATTERN = /^[6-9]\d{9}$/;

/**
 * Returns the message to show, or `undefined` when the value is acceptable.
 * Returning the message itself lets a page render it as-is.
 */
export function validateEmail(email: string): string | undefined {
  const value = email.trim();

  if (!value) return 'Email is required.';
  if (!EMAIL_PATTERN.test(value)) return 'Enter a valid email address.';

  return undefined;
}

/** Checks the password complexity rules in the order they are listed. */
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

/** The registration form cannot be submitted without the T&C tick. */
export function validateTerms(accepted: boolean): string | undefined {
  return accepted ? undefined : 'Please accept the Terms & Conditions.';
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

/** AC-01.2: exactly six digits, nothing else. */
export function validateOtp(otp: string): string | undefined {
  const value = otp.trim();

  if (!value) return 'Enter the OTP we sent you.';
  if (!/^\d+$/.test(value)) return 'An OTP contains digits only.';
  if (value.length !== OTP_LENGTH) {
    return `The OTP is ${OTP_LENGTH} digits long.`;
  }

  return undefined;
}

/**
 * Required by `POST /api/auth/register`, which the backend names
 * `fullName`. Not in the written spec, but the call fails without it.
 */
export function validateFullName(fullName: string): string | undefined {
  const value = fullName.trim();

  if (!value) return 'Please enter your full name.';
  if (value.length < 2) return 'That name looks too short.';

  return undefined;
}

/** Values collected by the registration form (AC-01.1). */
export interface SignupInput {
  fullName: string;
  email: string;
  password: string;
  mobile: string;
  terms: boolean;
}

/** Values collected by the login form (AC-01.4). */
export interface LoginInput {
  email: string;
  password: string;
}

/** Values collected by the OTP entry screen (AC-01.2). */
export interface OtpInput {
  otp: string;
}

/** Validates every registration field. `{}` means the form is valid. */
export function validateSignup(input: SignupInput): AuthErrors {
  const errors: AuthErrors = {};

  const fullName = validateFullName(input.fullName);
  if (fullName) errors.fullName = fullName;

  const email = validateEmail(input.email);
  if (email) errors.email = email;

  const password = validatePassword(input.password);
  if (password) errors.password = password;

  const mobile = validateMobile(input.mobile);
  if (mobile) errors.mobile = mobile;

  const terms = validateTerms(input.terms);
  if (terms) errors.terms = terms;

  return errors;
}

/**
 * Login only checks that the fields are present and shaped correctly —
 * the complexity rules exist for *setting* a password, not for typing an
 * existing one. Whether the pair is correct is the backend's decision.
 */
export function validateLogin(input: LoginInput): AuthErrors {
  const errors: AuthErrors = {};

  const email = validateEmail(input.email);
  if (email) errors.email = email;

  if (!input.password) errors.password = 'Password is required.';

  return errors;
}

/** Validates the OTP box before it is sent to the backend. */
export function validateOtpEntry(input: OtpInput): AuthErrors {
  const errors: AuthErrors = {};

  const otp = validateOtp(input.otp);
  if (otp) errors.otp = otp;

  return errors;
}

/** True when a validation result holds at least one error. */
export function hasErrors(errors: AuthErrors): boolean {
  return Object.keys(errors).length > 0;
}

/**
 * HTTP statuses mapped to wording that is safe for a user to read. This
 * allow-list is the ONLY source of error text — anything not listed here
 * falls through to `GENERIC_ERROR_MESSAGE`.
 */
const SAFE_STATUS_MESSAGES: Readonly<Record<number, string | undefined>> = {
  400: 'Please check the details you entered.',
  401: 'Email or password is incorrect.',
  403: 'You do not have permission to do that.',
  404: 'We could not find what you asked for.',
  409: 'An account with this email address already exists.',
  410: 'That code has expired. Please request a new one.',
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
 * Turns any failure into a message that is safe to show to a user.
 *
 * It never forwards `error.message`, a stack trace, a response body,
 * hostnames or framework internals — the HTTP status is looked up in the
 * allow-list above, and every other case collapses to
 * `GENERIC_ERROR_MESSAGE`. Safe by construction: raw text is never used.
 */
export function sanitizeErrorMessage(error: unknown): string {
  const status = readStatus(error);
  if (status === undefined) return GENERIC_ERROR_MESSAGE;

  return SAFE_STATUS_MESSAGES[status] ?? GENERIC_ERROR_MESSAGE;
}