export const OTP_PROVIDER = 'OTP_PROVIDER';

export const OTP_POLICY = {
  CODE_LENGTH: 6,
  EXPIRY_SECONDS: 10 * 60,
  MAX_WRONG_ATTEMPTS: 5,
  RESEND_COOLDOWN_SECONDS: 60,
} as const;

export const OTP_REDIS_PREFIX = {
  CODE: 'otp:code:',
  ATTEMPTS: 'otp:attempts:',
  COOLDOWN: 'otp:cooldown:',
} as const;
