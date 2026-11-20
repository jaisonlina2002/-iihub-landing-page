/**
 * account_role values a person can choose in profile setup (Master doc 6.2)
 * - the five individual personas. Registration never submits one (M2-4-03):
 * organisations and institutions have their own sign-up (M2-4-06 / M2-5-02),
 * and account_role never decides permissions (M2-4-02). The DB CHECK lists
 * the same five values; the column defaults to an empty array.
 */
export const ACCOUNT_ROLES = [
  'student',
  'researcher',
  'employee',
  'mentor',
  'freelancer',
] as const;

export type AccountRole = (typeof ACCOUNT_ROLES)[number];

export const ACCOUNT_STATES = {
  PENDING_VERIFICATION: 'pending_verification',
  /**
   * Reserved for a user account held back after verification. Organisation
   * sign-up (M2-4-06) does not use it: the organisation row is pending_approval
   * until the email code proves the domain, and the admin's user row goes
   * straight from pending_verification to active.
   */
  PENDING_APPROVAL: 'pending_approval',
  ACTIVE: 'active',
} as const;

export type AccountState = (typeof ACCOUNT_STATES)[keyof typeof ACCOUNT_STATES];

/**
 * Sign-up collects "First name" and an optional "Last name". The users row
 * stores them three ways: first_name and last_name as given, plus full_name
 * composed for profile display. Only first_name feeds the OTP email greeting,
 * so a user named "Aakash S" is greeted with "Hi Aakash," not "Hi Aakash S,".
 */
export function composeFullName(firstName: string, lastName?: string | null): string {
  return `${firstName} ${lastName ?? ''}`.trim();
}

/**
 * bcrypt work factor: ~0.5 s per hash with bcryptjs (measured, Node 20).
 * Sign-up is rate limited to 5/hour per IP, which caps the CPU cost.
 */
export const BCRYPT_COST = 12;

/** Mobiles are entered as 10 digits and stored with the India country code. */
export const INDIA_COUNTRY_CODE = '+91';

/**
 * 8-72 characters with upper, lower, digit and symbol. 72 is bcrypt's limit -
 * anything longer would be silently truncated, so two different passwords
 * could hash the same. Shared by sign-up (RegisterDto) and reset
 * (ResetPasswordDto, M2-4-04).
 */
export const PASSWORD_PATTERN =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d\s]).{8,72}$/;

/**
 * Which T&C text the person accepted, stored on users.terms_version (TC_AUTH_001
 * / DPDP). Override with TERMS_VERSION when the wording changes.
 */
export const TERMS_VERSION = process.env.TERMS_VERSION?.trim() || '2026-11-08';

/** Validation messages, worded as the test cases expect them. */
export const REGISTRATION_MESSAGES = {
  TERMS: 'Please accept Terms & Conditions to proceed', // TC_AUTH_002
  MOBILE: 'Please enter a valid 10-digit mobile number', // TC_AUTH_003
  EMAIL: 'Please enter a valid email address',
  PASSWORD:
    'Password must be 8-72 characters with an upper case letter, a lower case letter, a digit and a special character',
  DUPLICATE_EMAIL: 'An account with this email already exists',
  DUPLICATE_MOBILE: 'An account with this mobile number already exists',
} as const;
