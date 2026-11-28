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
  | 'identifier'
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

/**
 * A username, as the sign-in field accepts one: 3-32 characters drawn from
 * letters, digits, dot, dash and underscore. Chosen so it cannot be confused
 * with an email address and cannot contain spaces or `@`.
 */
const USERNAME_PATTERN = /^[A-Za-z0-9._-]{3,32}$/;

/**
 * Accepts EITHER an email address or a username — the single sign-in field
 * is labelled "Email or Username".
 *
 * Anything containing `@` is routed to `validateEmail`; everything else is
 * treated as a username. The split has to happen on `@` rather than on a
 * full match, because `not-an-email@` must not be accepted as a *username*
 * just because it fails the email rules.
 *
 * Note: the project's email pattern treats the top-level domain as optional,
 * so `a@b` validates here (it is also accepted by the sign-up screen). That
 * is the pre-existing rule and is deliberately not tightened in this module
 * alone — the two screens share one pattern.
 */
export function validateIdentifier(value: string): string | undefined {
  const trimmed = value.trim();

  if (!trimmed) return 'Enter your email address or username.';
  if (trimmed.includes('@')) return validateEmail(trimmed);

  if (!USERNAME_PATTERN.test(trimmed)) {
    return 'A username is 3-32 characters: letters, numbers, dot, dash or underscore.';
  }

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

/**
 * Values collected by the login form (AC-01.4).
 *
 * `identifier` is whatever the user typed into the "Email or Username" box.
 * The API still names its field `email`, so `LoginForm` maps it across —
 * see the note there about the backend change this needs.
 */
export interface LoginInput {
  identifier: string;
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
 * Sign-in only checks that the fields are present and shaped correctly —
 * the complexity rules exist for *setting* a password, not for typing an
 * existing one. Whether the pair is correct is the backend's decision.
 */
export function validateLogin(input: LoginInput): AuthErrors {
  const errors: AuthErrors = {};

  const identifier = validateIdentifier(input.identifier);
  if (identifier) errors.identifier = identifier;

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
  404: 'We could not find what you were looking for.',
  409: 'An account with this email address already exists.',
  410: 'This code has expired. Please request a new one.',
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

/* ======================================================================= *
 * M2-4-09 - sign-in hardening, recovery, and post-auth redirects
 * ======================================================================= */

/** Shown when the request never reached our backend (network / CORS). */
export const NETWORK_ERROR_MESSAGE =
  'We could not reach the server. Check your connection and try again.';

/**
 * The ONLY credential failure wording the sign-in screen may show.
 *
 * Deliberately identical for "no such user", "wrong password" and
 * "account does not exist yet" - anything more specific would let an
 * attacker confirm which email addresses are registered.
 */
export const GENERIC_LOGIN_ERROR = 'Invalid email or password.';

/**
 * Shown for `423 Locked` and `429 Too Many Requests`.
 *
 * This is the one detail that is safe to reveal, because the user already
 * knows the credentials they typed were accepted far enough to be counted.
 */
export const ACCOUNT_LOCKED_MESSAGE =
  'Too many failed attempts. Your account is locked for a few minutes. Please try again later.';

/**
 * The response `/forgot-password` shows, ALWAYS.
 *
 * Whether the identifier resolves to an account is never revealed, so this
 * sentence is returned on success, on unknown identifier, and on a
 * validation failure alike. The wording deliberately says "those details"
 * rather than naming the channel, because the field accepts an email OR a
 * username.
 */
export const RECOVERY_CONFIRMATION_MESSAGE =
  'If an account matches those details, a verification code has been sent.';

/**
 * Shown when the password was right and a code was emailed moments ago:
 * signing in again within the resend wait (60 s) answers 429 too, but the
 * account is not locked. Safe to say: the server only gets this far after
 * a correct password.
 */
export const CODE_ALREADY_SENT_MESSAGE =
  'We already sent you a code. Check your email, or try again in a minute.';

/** The server's own `message` for a failed request, if any (not shown on screen as is). */
function readServerMessage(error: unknown): string | undefined {
  for (const candidate of [error, (error as { cause?: unknown } | null)?.cause]) {
    const message = (candidate as { response?: { data?: { message?: unknown } } } | null | undefined)
      ?.response?.data?.message;
    if (typeof message === 'string') return message;
  }
  return undefined;
}

/**
 * Sign-in errors, sanitised for an anti-enumeration screen.
 *
 * Unlike `sanitizeErrorMessage` - which maps each status to a different
 * sentence and would therefore leak which addresses exist - this returns
 * ONE message for every credential outcome, with these exceptions:
 *
 *   - `429` "wait before requesting a new code" -> a code was already sent
 *     (only reachable with the right password);
 *   - `423` / other `429` -> lockout, which is safe and useful to disclose;
 *   - no status at all -> the request never completed, so blaming the
 *     password would send the user retyping it for no reason. That case
 *     keeps the network message instead.
 */
export function sanitizeLoginError(error: unknown): string {
  const status = readStatus(error);

  if (status === undefined) return NETWORK_ERROR_MESSAGE;
  if (status === 429 && /wait before requesting a new code/i.test(readServerMessage(error) ?? '')) {
    return CODE_ALREADY_SENT_MESSAGE;
  }
  if (status === 423 || status === 429) return ACCOUNT_LOCKED_MESSAGE;

  return GENERIC_LOGIN_ERROR;
}

/**
 * The message `/forgot-password` shows after a submit.
 *
 * Every HTTP outcome collapses to the same ambiguous sentence, so the
 * response is byte-identical for a real account, an unknown one, and a
 * malformed identifier. Only a request that never reached the server
 * differs - that tells the user nothing about their account, and pretending
 * a code was sent when none could have been would be worse than useless.
 */
export function sanitizeRecoveryError(error: unknown): string {
  const status = readStatus(error);

  if (status === undefined) return NETWORK_ERROR_MESSAGE;

  return RECOVERY_CONFIRMATION_MESSAGE;
}

/* --------------------------- /reset-password -------------------------- */

/**
 * Safe wording for each `/reset-password` failure the task calls out.
 *
 * These four ARE meant to be distinguishable: unlike sign-in, the user has
 * already proved they own the recovery code's destination, so telling them
 * *why* it failed saves them from retyping a password that was fine.
 */
export const RESET_MESSAGES = {
  /** `410 Gone` - the code aged out. */
  expired: 'This code has expired. Please request a new one.',
  /** `400` / `401` / `422` - wrong digits (the server answers a wrong code with 401). */
  incorrect: 'That code is not correct. Please check it and try again.',
  /** `429` - throttled. */
  tooManyRequests:
    'Too many attempts. Please wait a moment and try again.',
  /** `423` - the account itself is locked. */
  locked: ACCOUNT_LOCKED_MESSAGE,
  /** Anything else. */
  generic: GENERIC_ERROR_MESSAGE,
} as const;

/** Maps a `/reset-password` failure onto `RESET_MESSAGES`. */
export function sanitizeResetError(error: unknown): string {
  const status = readStatus(error);

  if (status === undefined) return NETWORK_ERROR_MESSAGE;
  if (status === 410) return RESET_MESSAGES.expired;
  if (status === 423) return RESET_MESSAGES.locked;
  if (status === 429) return RESET_MESSAGES.tooManyRequests;
  if (status === 400 || status === 401 || status === 422) return RESET_MESSAGES.incorrect;

  return RESET_MESSAGES.generic;
}

/** Values collected on `/reset-password`. */
export interface ResetPasswordInput {
  otp: string;
  password: string;
  confirmPassword: string;
}

/** Fields that can hold an error on `/reset-password`. */
export type ResetPasswordField = keyof ResetPasswordInput;

/** Errors keyed by field. `{}` means "the form is valid". */
export type ResetPasswordErrors = Partial<Record<ResetPasswordField, string>>;

/**
 * The password half of `/reset-password`.
 *
 * The code half now lives on `/forgot-password`, where the code is typed and
 * carried forward, so this is the part the reset screen actually collects.
 * The password bar is unchanged - `validatePassword` is still the single
 * source shared with sign-up.
 */
export interface NewPasswordInput {
  password: string;
  confirmPassword: string;
}

/** Fields that can hold a password error. */
export type NewPasswordField = keyof NewPasswordInput;

/** Errors keyed by field. `{}` means "both fields are fine". */
export type NewPasswordErrors = Partial<Record<NewPasswordField, string>>;

export function validateNewPassword(
  input: NewPasswordInput
): NewPasswordErrors {
  const errors: NewPasswordErrors = {};

  const password = validatePassword(input.password);
  if (password) errors.password = password;

  if (!input.confirmPassword) {
    errors.confirmPassword = 'Please re-enter your new password.';
  } else if (input.password !== input.confirmPassword) {
    errors.confirmPassword = 'Passwords do not match.';
  }

  return errors;
}

/**
 * Validates `/reset-password`.
 *
 * The password has to clear exactly the same bar as the sign-up screen -
 * `validatePassword` is the single source for both, so a password that was
 * strong enough to register is always strong enough to reset to, and the
 * two screens can never drift apart.
 */
export function validateResetPassword(
  input: ResetPasswordInput
): ResetPasswordErrors {
  const errors: ResetPasswordErrors = {};

  const otp = validateOtp(input.otp);
  if (otp) errors.otp = otp;

  return { ...errors, ...validateNewPassword(input) };
}

/**
 * True when `value` is a path INSIDE our own app.
 *
 * `callbackUrl` arrives from the query string, so it is attacker-controlled
 * until proven otherwise. A login form that redirects to whatever it is
 * handed is an open-redirect phishing vector: `?callbackUrl=https://evil.example`
 * would bounce a freshly-authenticated user to a page that looks like ours.
 *
 * Accepted:  `/dashboard`, `/profile-setup?from=login`
 * Rejected:  `//evil.example`, `https://evil.example`, `/\evil`, `javascript:...`
 *
 * The two-slash and backslash cases are the ones that matter - browsers
 * treat `//host` and `/\host` as protocol-relative, so both leave the site.
 */
export function isSafeInternalPath(value: string | null | undefined): boolean {
  if (!value) return false;
  if (!value.startsWith('/')) return false;
  if (value.startsWith('//')) return false;
  if (value.startsWith('/\\')) return false;
  if (value.includes('\\')) return false;

  return true;
}

/** Falls back to `/welcome` when `callbackUrl` is absent or unsafe. */
export function resolvePostAuthPath(
  callbackUrl: string | null | undefined,
  fallback = '/welcome'
): string {
  return isSafeInternalPath(callbackUrl) ? (callbackUrl as string) : fallback;
}

/**
 * Returns `value` (trimmed) only when it parses as an `http:` or `https:` URL.
 * Rejects `javascript:`, `data:`, `vbscript:`, relative paths, and malformed
 * values so untrusted profile/post links cannot inject script URIs into `<a href>`.
 */
export function safeHttpUrl(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return trimmed;
  } catch {
    return null;
  }
}

/**
 * Allows either a safe in-app path (`/path`) or an `http:` / `https:` URL.
 * Used before imperative browser navigation (`window.location.assign`).
 */
export function safeNavigationUrl(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  if (isSafeInternalPath(trimmed)) return trimmed;
  return safeHttpUrl(trimmed);
}
