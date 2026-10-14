/**
 * account_role values a user can sign up with (Master doc 6.2) - the five
 * individual personas. The old college_admin / corporate_admin sign-ups are
 * retired with the final schema (M2-4-01): organisations and institutions
 * have their own sign-up (M2-5-02 / M2-5-03), and account_role never
 * decides permissions (M2-4-02). The DB CHECK lists the same five values.
 */
export const ACCOUNT_ROLES = [
  'student',
  'researcher',
  'employee',
  'mentor',
  'freelancer',
] as const;

export type AccountRole = (typeof ACCOUNT_ROLES)[number];

// Retired admin personas: unreachable through the DTO, kept until M2-4-03
// removes accountRole from registration entirely.
const APPROVAL_REQUIRED_ROLES: ReadonlySet<string> = new Set<string>([
  'college_admin',
  'corporate_admin',
]);

export const ACCOUNT_STATES = {
  PENDING_VERIFICATION: 'pending_verification',
  /** Email verified; login is blocked until an admin approves (TC_AUTH_004). */
  PENDING_APPROVAL: 'pending_approval',
  ACTIVE: 'active',
} as const;

export type AccountState = (typeof ACCOUNT_STATES)[keyof typeof ACCOUNT_STATES];

/** Where an account goes once its email code is verified. */
export function stateAfterEmailVerified(accountRole: string | null): AccountState {
  return accountRole !== null && APPROVAL_REQUIRED_ROLES.has(accountRole)
    ? ACCOUNT_STATES.PENDING_APPROVAL
    : ACCOUNT_STATES.ACTIVE;
}

/**
 * Sign-up collects one "Full name" field. The users row stores it three ways:
 * full_name as typed (profile display), plus first_name / last_name split on
 * the first space. Only first_name feeds the OTP email greeting, so a user
 * named "Aakash S" is greeted with "Hi Aakash," not "Hi Aakash S,".
 */
export function splitFullName(fullName: string): {
  firstName: string;
  lastName: string | null;
} {
  const normalized = fullName.trim().replace(/\s+/g, ' ');
  const space = normalized.indexOf(' ');
  if (space === -1) return { firstName: normalized, lastName: null };
  return {
    firstName: normalized.slice(0, space),
    lastName: normalized.slice(space + 1),
  };
}

/**
 * bcrypt work factor: ~0.5 s per hash with bcryptjs (measured, Node 20).
 * Sign-up is rate limited to 5/hour per IP, which caps the CPU cost.
 */
export const BCRYPT_COST = 12;

/** Mobiles are entered as 10 digits and stored with the India country code. */
export const INDIA_COUNTRY_CODE = '+91';

/** Validation messages, worded as the test cases expect them. */
export const REGISTRATION_MESSAGES = {
  TERMS: 'Please accept Terms & Conditions to proceed', // TC_AUTH_002
  MOBILE: 'Please enter a valid 10-digit mobile number', // TC_AUTH_003
  EMAIL: 'Please enter a valid email address',
  PASSWORD:
    'Password must be 8-72 characters with an upper case letter, a lower case letter, a digit and a special character',
  ROLE: `accountRole must be one of: ${ACCOUNT_ROLES.join(', ')}`,
  DUPLICATE_EMAIL: 'An account with this email already exists',
} as const;
