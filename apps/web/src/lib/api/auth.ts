/**
 * Internal API client for the auth flows.
 *
 * STRICT RULE: this module may only call our own backend routes
 * (`/api/auth/*`). The CPass messaging vendor must NEVER be contacted from
 * the browser — those credentials live on the backend, which calls CPass
 * itself. `buildAuthUrl()` enforces that at runtime, so a third-party URL
 * cannot be wired in here by accident.
 *
 * Every failure leaves this file already passed through
 * `sanitizeErrorMessage()`, so a page can render `error.message` directly
 * without leaking stack traces, hostnames or framework internals.
 */

import { sanitizeErrorMessage } from '../validation/auth';

import { API_BASE_URL } from './client';

/** Roles the backend `RegisterDto` accepts for `accountRole`. */
export type AccountRole =
  | 'student'
  | 'researcher'
  | 'employee'
  | 'mentor'
  | 'freelancer'
  | 'college_admin'
  | 'corporate_admin';

/** Fields `POST /api/auth/register` accepts today. */
export interface RegisterPayload {
  fullName: string;
  email: string;
  mobile: string;
  password: string;
  accountRole: AccountRole;
  acceptTerms: boolean;
}

/** Fields `POST /api/auth/login` accepts today. */
export interface LoginPayload {
  email: string;
  password: string;
}

/** `identifier` is the email or mobile the OTP was sent to (AC-01.2). */
export interface VerifyOtpPayload {
  identifier: string;
  otp: string;
}

export interface ResendOtpPayload {
  identifier: string;
}

/** The body every auth endpoint answers with today. */
export interface AuthResponse {
  message: string;
  [key: string]: unknown;
}

/**
 * A failure that is always safe to display: `message` has already been
 * through the sanitizer. `status` and `retryAfterSeconds` exist for flow
 * logic (e.g. a resend countdown) — they are not for showing to the user.
 */
export class AuthApiError extends Error {
  readonly status?: number;
  readonly retryAfterSeconds?: number;

  constructor(
    message: string,
    options: { status?: number; retryAfterSeconds?: number } = {}
  ) {
    super(message);
    this.name = 'AuthApiError';
    this.status = options.status;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }
}

/** Shown when the request never reached our backend. */
const NETWORK_ERROR_MESSAGE =
  'We could not reach the server. Check your connection and try again.';

/** The only paths this module is allowed to call. */
const AUTH_ROUTES = {
  register: '/api/auth/register',
  login: '/api/auth/login',
  verifyOtp: '/api/auth/otp/verify',
  resendOtp: '/api/auth/otp/resend',
} as const;

type AuthRoute = keyof typeof AUTH_ROUTES;

/**
 * Builds the absolute URL and refuses anything that is not one of our own
 * `/api/auth/*` routes — the guard that keeps the "internal endpoints
 * only" rule true at runtime, not just in a comment.
 */
function buildAuthUrl(route: AuthRoute): string {
  const path = AUTH_ROUTES[route];

  if (!path.startsWith('/api/auth/')) {
    // Developer error: keep the wording generic so no route can leak.
    throw new AuthApiError('Something went wrong. Please try again.');
  }

  return `${API_BASE_URL}${path}`;
}

/** Reads `Retry-After` (in seconds) when the backend throttles us. */
function readRetryAfter(response: Response): number | undefined {
  const raw = response.headers.get('Retry-After');
  const seconds = raw === null ? Number.NaN : Number.parseInt(raw, 10);

  return Number.isFinite(seconds) && seconds > 0 ? seconds : undefined;
}

/** Returns the parsed body, or `{ message: '' }` when there is none. */
async function readBody(response: Response): Promise<AuthResponse> {
  const text = await response.text();
  if (!text) return { message: '' };

  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    const message = typeof parsed.message === 'string' ? parsed.message : '';

    return { ...parsed, message };
  } catch {
    return { message: '' };
  }
}

/** POSTs JSON to one internal auth route and returns its body. */
async function postJson(
  route: AuthRoute,
  payload: unknown
): Promise<AuthResponse> {
  let response: Response;

  try {
    response = await fetch(buildAuthUrl(route), {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      // Session is an httpOnly cookie - without credentials the browser
      // would drop the Set-Cookie on login (cross-origin :3000 -> :4000).
      credentials: 'include',
      body: JSON.stringify(payload),
    });
  } catch {
    // fetch only rejects on network / CORS failures. The browser's own
    // message can name the host we tried to reach, so it is discarded.
    throw new AuthApiError(NETWORK_ERROR_MESSAGE);
  }

  if (!response.ok) {
    // The status alone picks the wording — the body is never read, so a
    // stack trace or SQL error in it cannot reach the UI.
    throw new AuthApiError(sanitizeErrorMessage(response), {
      status: response.status,
      retryAfterSeconds: readRetryAfter(response),
    });
  }

  return readBody(response);
}

/**
 * Creates an account — `POST /api/auth/register` (AC-01.1).
 *
 * Sends all six `RegisterDto` fields: `fullName`, `email`, `mobile`,
 * `password`, `accountRole`, `acceptTerms` - the same shape
 * `validateSignup()` enforces client-side before this is called.
 */
export async function registerUser(
  payload: RegisterPayload
): Promise<AuthResponse> {
  return postJson('register', payload);
}

/** Signs in — `POST /api/auth/login` (AC-01.4). */
export async function loginUser(payload: LoginPayload): Promise<AuthResponse> {
  return postJson('login', payload);
}

/** Confirms the 6-digit code — `POST /api/auth/otp/verify` (AC-01.2). */
export async function verifyOtp(
  payload: VerifyOtpPayload
): Promise<AuthResponse> {
  return postJson('verifyOtp', payload);
}

/** Asks for a new code — `POST /api/auth/otp/resend` (AC-01.2). */
export async function resendOtp(
  payload: ResendOtpPayload
): Promise<AuthResponse> {
  return postJson('resendOtp', payload);
}
