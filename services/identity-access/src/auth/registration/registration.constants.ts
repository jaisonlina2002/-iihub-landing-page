/**
 * account_role values a user can sign up with. The first five are the
 * individual personas (Master doc 6.2); the two admin roles are the
 * institutional sign-ups that need Super Admin approval (TC_AUTH_004).
 */
export const ACCOUNT_ROLES = [
  'student',
  'researcher',
  'employee',
  'mentor',
  'freelancer',
  'college_admin',
  'corporate_admin',
] as const;

export type AccountRole = (typeof ACCOUNT_ROLES)[number];

const APPROVAL_REQUIRED_ROLES: ReadonlySet<string> = new Set<AccountRole>([
  'college_admin',
  'corporate_admin',
]);

export const ACCOUNT_STATES = {
  PENDING_VERIFICATION: 'pending_verification',
  /** Email verified; may log in but stays restricted until an admin approves. */
  PENDING_APPROVAL: 'pending_approval',
  ACTIVE: 'active',
} as const;

export type AccountState = (typeof ACCOUNT_STATES)[keyof typeof ACCOUNT_STATES];

/** Where an account goes once its email code is verified. */
export function stateAfterEmailVerified(accountRole: string): AccountState {
  return APPROVAL_REQUIRED_ROLES.has(accountRole)
    ? ACCOUNT_STATES.PENDING_APPROVAL
    : ACCOUNT_STATES.ACTIVE;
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
