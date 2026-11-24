export const ACCOUNT_MESSAGES = {
  WRONG_PASSWORD: 'The password is incorrect.',
  TOO_MANY_PASSWORD_ATTEMPTS: 'Too many incorrect passwords. Try again in a few minutes.',
  NO_PASSWORD:
    'This account has no password (it signs in with Google). Use "Forgot password" to set one.',
  SAME_PASSWORD: 'Choose a password different from your current one.',
  PASSWORD_REQUIRED: 'Enter your password to change this.',
  EMAIL_IN_USE: 'That email is already used by another account.',
  PHONE_IN_USE: 'That mobile number is already used by another account.',
  SAME_EMAIL: 'That is already your email.',
  SAME_PHONE: 'That is already your mobile number.',
  ALREADY_VERIFIED: 'This is already verified.',
  NO_PHONE: 'Add a mobile number first.',
  GOOGLE_EMAIL: 'This account signs in with Google, so its email cannot be changed here.',
  BAD_PHONE: 'Enter a 10-digit mobile number starting with 6, 7, 8 or 9.',
  CODE_EXPIRED: 'That code has expired. Request a new one.',
  WORK_DOMAIN_ONLY:
    'This account is linked to an organisation or institution, so its email can only move to an address on the verified work domain.',
  NO_VERIFIED_WORK_DOMAIN:
    'Your organisation or institution has no verified work domain yet, so its sign-in email cannot be changed.',
} as const;

/** How long a requested change waits for its code (matches the code's own life). */
export const PENDING_CONTACT_SECONDS = 10 * 60;

/** Wrong current passwords allowed per window before the account is paused. */
export const PASSWORD_ATTEMPTS = { MAX: 5, WINDOW_SECONDS: 15 * 60 } as const;

export const pendingKey = (userId: string, channel: string) =>
  `account:contact:pending:${userId}:${channel}`;
export const otpKey = (userId: string, channel: string) => `contact:${userId}:${channel}`;
export const passwordFailKey = (userId: string) => `account:password:fails:${userId}`;
