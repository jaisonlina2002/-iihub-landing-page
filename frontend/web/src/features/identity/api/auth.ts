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

import { NETWORK_ERROR_MESSAGE, sanitizeErrorMessage } from '@shared/validation/auth';

import { API_BASE_URL } from '../../../shared/api-client/client';

/**
 * Roles are no longer sent at sign-up. Personas are chosen later in the
 * profile-setup flow. Kept only so existing imports keep compiling.
 */
export type AccountRole =
  | 'student'
  | 'researcher'
  | 'employee'
  | 'mentor'
  | 'freelancer'
  | 'college_admin'
  | 'corporate_admin';

/**
 * Fields `POST /api/auth/register` accepts.
 *
 * `fullName` and `accountRole` are NOT accepted any more: the API rejects
 * unknown fields with a 400, so they must never be sent.
 */
export interface RegisterPayload {
  firstName: string;
  lastName?: string;
  email: string;
  /** 10 digits, starts with 6 to 9. */
  mobile: string;
  password: string;
  acceptTerms: boolean;
}

/** Fields `POST /api/auth/login` accepts today: email OR username in `identifier`. */
export interface LoginPayload {
  /**
   * The email OR the username from the single "Email or Username" box. It is
   * `identifier`, not `email`: the server validates the legacy `email` field
   * as an email address only, so a username sent there is refused with a 400.
   */
  identifier: string;
  password: string;
  rememberMe?: boolean;
}

/** `identifier` is the email or mobile the OTP was sent to (AC-01.2). */
export interface VerifyOtpPayload {
  identifier: string;
  otp: string;
  /** "Remember this device" was ticked: a correct code then skips the code for 30 days on this browser. */
  rememberMe?: boolean;
}

export interface ResendOtpPayload {
  identifier: string;
}

/**
 * `POST /api/auth/forgot-password` (M2-4-09).
 *
 * The server MUST answer identically for a known and an unknown
 * identifier, so the UI can never distinguish the two.
 */
export interface ForgotPasswordPayload {
  identifier: string;
}

/** `POST /api/auth/reset-password` (M2-4-09). */
export interface ResetPasswordPayload {
  identifier: string;
  otp: string;
  password: string;
}

/**
 * `POST /api/auth/google/confirm` (M2-4-09 / M2-4-07).
 *
 * Name and email are NOT sent: they were established by Google and the
 * server already holds them for the pending OAuth session. Only what the
 * user added on this screen goes across - the optional Indian mobile
 * number and the consent tick.
 */
export interface ConfirmGooglePayload {
  mobile?: string;
  acceptTerms: boolean;
}

export interface GooglePendingProfile {
  name: string;
  email: string;
  picture: string | null;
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

/** The only paths this module is allowed to call. */
const AUTH_ROUTES = {
  register: '/api/auth/register',
  login: '/api/auth/login',
  verifyOtp: '/api/auth/otp/verify',
  resendOtp: '/api/auth/otp/resend',
  // M2-4-09 - see docs/api/backend-changes.md for the server-side contract.
  forgotPassword: '/api/auth/forgot-password',
  resetPassword: '/api/auth/reset-password',
  googlePending: '/api/auth/google/pending',
  googleConfirm: '/api/auth/google/confirm',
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

async function getJson<T>(route: AuthRoute): Promise<T> {
  let response: Response;

  try {
    response = await fetch(buildAuthUrl(route), {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
      credentials: 'include',
    });
  } catch {
    throw new AuthApiError(NETWORK_ERROR_MESSAGE);
  }

  if (!response.ok) {
    throw new AuthApiError(sanitizeErrorMessage(response), {
      status: response.status,
      retryAfterSeconds: readRetryAfter(response),
    });
  }

  return (await readBody(response)) as T;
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
 * Sends `firstName`, `lastName` (optional), `email`, `mobile`, `password`
 * and `acceptTerms`. Do not add any other field: unknown fields get a 400.
 */
export async function registerUser(
  payload: RegisterPayload
): Promise<AuthResponse> {
  return postJson('register', payload);
}

/**
 * Signs a person in — `POST /api/auth/login` (AC-01.4), in two steps.
 *
 * A correct password does NOT create the session: it issues a 6-digit code
 * to the account's email and answers `{ otpSent: true }`. The POST
 * /api/auth/otp/verify call with that code creates the session and sets the
 * cookies, exactly as it does at sign-up. A wrong password never sends a
 * code, so the inbox cannot be spammed by password guessing.
 */
export async function loginUser(payload: LoginPayload): Promise<AuthResponse> {
  return postJson('login', payload);
}

/**
 * Confirms the 6-digit code — `POST /api/auth/otp/verify` (AC-01.2).
 *
 * A correct code now also signs the person in: the server sets the
 * `i2hub_at` and `i2hub_rt` cookies, so no second sign-in call is needed.
 * The response also carries the tokens for Bearer clients.
 */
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

/**
 * Starts password recovery — `POST /api/auth/forgot-password`.
 *
 * Callers must show `RECOVERY_CONFIRMATION_MESSAGE` for BOTH success and
 * failure. The status is carried on the error for flow logic only and must
 * never be rendered.
 */
export async function forgotPassword(
  payload: ForgotPasswordPayload
): Promise<AuthResponse> {
  return postJson('forgotPassword', payload);
}

/**
 * Completes password recovery — `POST /api/auth/reset-password`.
 *
 * Distinct from `verifyOtp`: this consumes the recovery code and sets the
 * new password in one transaction, so a code cannot be spent twice.
 */
export async function resetPassword(
  payload: ResetPasswordPayload
): Promise<AuthResponse> {
  return postJson('resetPassword', payload);
}

/**
 * Reads the server-held, verified Google profile for the pending confirm step.
 * The pending OAuth cookie identifies the profile; no PII is passed in the URL.
 */
export async function getGooglePendingProfile(): Promise<GooglePendingProfile> {
  return getJson<GooglePendingProfile>('googlePending');
}

/**
 * Finishes a first-time Google sign-in — `POST /api/auth/google/confirm`.
 *
 * Requires the pending OAuth session cookie the Google callback set. Sends
 * only what the user added on the confirm-details screen.
 */
export async function confirmGoogleAccount(
  payload: ConfirmGooglePayload
): Promise<AuthResponse> {
  return postJson('googleConfirm', payload);
}