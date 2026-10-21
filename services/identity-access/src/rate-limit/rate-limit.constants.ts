export const RATE_LIMIT_REDIS_CLIENT = 'RATE_LIMIT_REDIS_CLIENT';

export const RATE_LIMITS = {
  LOGIN: {
    maxAttempts: 5,
    windowSeconds: 60,
  },
  OTP: {
    maxAttempts: 3,
    windowSeconds: 60,
  },
  REGISTRATION: {
    maxAttempts: 5,
    windowSeconds: 60 * 60,
  },
  // GET /api/auth/org/domain-status - a probe fired while the person types,
  // so it is far more generous than the write paths but still bounded.
  DOMAIN_STATUS: {
    maxAttempts: 30,
    windowSeconds: 60,
  },
  FAILED_LOGIN: {
    maxAttempts: 5,
    windowSeconds: 15 * 60,
  },
} as const;