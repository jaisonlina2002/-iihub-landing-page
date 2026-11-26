import axios, { type AxiosInstance } from 'axios';

import { setSignedInHint } from '@/shared/session/signedInHint';

import { refreshSessionOnce } from './sessionRefresh';
import {
  GENERIC_MESSAGE,
  NETWORK_MESSAGE,
  TIMEOUT_MESSAGE,
  isDisplaySafe,
  statusMessage,
  userMessage,
} from '@shared/api/user-message';

/**
 * Base URL of the backend API.
 *
 * `NEXT_PUBLIC_*` variables are inlined into the browser bundle at build time,
 * so this value is safe to read from Client Components as well as from server
 * code. A trailing slash is trimmed so relative paths such as `/health`
 * compose cleanly with the base URL.
 *
 * Override it in `.env.local` (local dev) or in the process environment
 * (Docker Compose / CI).
 */
export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000'
).replace(/\/+$/, '');

/** Fallback per-request timeout, in milliseconds. */
const DEFAULT_TIMEOUT_MS = 10_000;

/** Resolved timeout: `NEXT_PUBLIC_API_TIMEOUT_MS` when it is a positive int. */
export function resolveTimeoutMs(): number {
  const raw = process.env.NEXT_PUBLIC_API_TIMEOUT_MS;
  if (!raw) return DEFAULT_TIMEOUT_MS;

  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_TIMEOUT_MS;
}

/**
 * Normalised error raised by the response interceptor.
 *
 * Every failure — timeout, network/CORS failure, HTTP error status or a
 * non-`Error` rejection — arrives at the caller as an `ApiError` whose
 * `message` is a plain sentence a person can read (see user-message.ts), so
 * UI code can show it as it is. The technical description (status line, URL,
 * timeout) is in `detail`, for logs and debugging only.
 */
export class ApiError extends Error {
  readonly status?: number;
  readonly code?: string;
  readonly url?: string;
  /** Developer-facing description of the failure. Never shown on screen. */
  readonly detail?: string;

  constructor(
    message: string,
    options: {
      status?: number;
      code?: string;
      url?: string;
      detail?: string;
      cause?: unknown;
    } = {}
  ) {
    super(
      message,
      options.cause !== undefined ? { cause: options.cause } : undefined
    );
    this.name = 'ApiError';
    this.status = options.status;
    this.code = options.code;
    this.url = options.url;
    this.detail = options.detail;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

/**
 * The HTTP status of a failed call: `ApiError.status` (what apiClient throws),
 * or a raw axios error's `response.status`. Undefined for network failures,
 * timeouts and anything that is not an error response.
 */
export function errorStatus(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const direct = (error as { status?: unknown }).status;
  if (typeof direct === 'number') return direct;
  const nested = (error as { response?: { status?: unknown } }).response?.status;
  return typeof nested === 'number' ? nested : undefined;
}

/**
 * Extracts a message that is safe to show from anything thrown. An ApiError's
 * message is already plain; any other error's text is shown only when it
 * reads like a sentence for people, never a raw technical one.
 */
export function getErrorMessage(error: unknown): string {
  // An ApiError's message is built safe, but do not rely on that alone: a
  // message that reads like a status line or a URL ("API responded with 409
  // for https://...") must never reach the screen. Such a message is replaced
  // by the plain sentence for its status, the same wording the interceptor
  // would have used.
  if (isApiError(error)) {
    if (isDisplaySafe(error.message)) return error.message;
    return error.status === undefined ? GENERIC_MESSAGE : statusMessage(error.status);
  }
  if (error instanceof Error && isDisplaySafe(error.message)) return error.message;
  return GENERIC_MESSAGE;
}

function toApiError(error: unknown, baseURL: string): ApiError {
  if (isApiError(error)) return error;

  if (axios.isAxiosError(error)) {
    const url = error.config?.url ? `${baseURL}${error.config.url}` : baseURL;
    const status = error.response?.status;
    const statusText = error.response?.statusText;

    if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
      return new ApiError(TIMEOUT_MESSAGE, {
        code: error.code,
        url,
        detail: `Request to ${url} timed out after ${resolveTimeoutMs()}ms`,
        cause: error,
      });
    }

    if (error.response) {
      // The server's own sentence when it is written for people (a 4xx such
      // as "This link has expired"); otherwise the plain sentence for the status.
      const body = error.response.data as { message?: unknown } | undefined;
      return new ApiError(userMessage(status, body?.message), {
        status,
        code: error.code,
        url,
        detail: `API responded with ${status}${statusText ? ` ${statusText}` : ''} for ${url}`,
        cause: error,
      });
    }

    return new ApiError(NETWORK_MESSAGE, {
      code: error.code,
      url,
      detail:
        `Cannot reach the API at ${url}. The server refused the connection, ` +
        `the host is unreachable, or the request was blocked by CORS.`,
      cause: error,
    });
  }

  return new ApiError(getErrorMessage(error), {
    detail: error instanceof Error ? error.message : String(error),
    cause: error,
  });
}

export interface CreateApiClientOptions {
  /** Defaults to `API_BASE_URL` (`NEXT_PUBLIC_API_URL`). */
  baseURL?: string;
  /** Defaults to `NEXT_PUBLIC_API_TIMEOUT_MS` or 10 000 ms. */
  timeoutMs?: number;
}

/**
 * Builds an Axios instance wired with the shared defaults and the response
 * interceptor that converts every failure into an {@link ApiError}.
 *
 * The default export {@link apiClient} targets `NEXT_PUBLIC_API_URL`; route
 * handlers can create their own instance against a server-only URL such as
 * `API_URL`.
 */
export function createApiClient(
  options: CreateApiClientOptions = {}
): AxiosInstance {
  const baseURL = (options.baseURL ?? API_BASE_URL).replace(/\/+$/, '');

  const client = axios.create({
    baseURL,
    timeout: options.timeoutMs ?? resolveTimeoutMs(),
    // Session lives in httpOnly cookies set by the backend - the browser
    // attaches them only when the request opts into credentials, and the
    // API answers with Access-Control-Allow-Credentials: true (CORS).
    withCredentials: true,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
  });

  // The sign-in cookie is short (30 minutes) on purpose; the refresh cookie
  // lasts the whole session. When a request is answered 401 the client asks
  // for a fresh pair once (all requests that fail together share one call)
  // and repeats the request, so a person who is still signed in is not thrown
  // out every half hour. The auth routes themselves (sign-in, code, refresh)
  // are never retried: their 401 means what it says.
  // Every refresh goes through refreshSessionOnce, which also keeps the quiet
  // keep-alive and other tabs from refreshing at the same moment (a reused
  // refresh token ends the whole session on the server).
  const refreshSession = (): Promise<boolean> =>
    refreshSessionOnce(() =>
      // No custom header here: a non-safelisted header forces a CORS
      // preflight, and the server's allow-list does not include it, so the
      // refresh was blocked in the browser (people signed out at the
      // 30-minute token expiry). Content-Type is already allowed.
      client
        .post('/api/auth/refresh', {})
        .then(() => true)
        .catch(() => false)
    );

  client.interceptors.response.use(
    (response) => response,
    async (error: unknown) => {
      if (axios.isAxiosError(error) && error.response?.status === 401 && error.config) {
        const config = error.config as typeof error.config & { __retried?: boolean };
        const url = config.url ?? '';
        // Platform admins have their own short-lived cookie and no user session
        // to refresh. A 401 there means the admin door expired: show the login
        // screen instead of firing a user refresh that cannot help.
        if (!config.__retried && !url.startsWith('/api/auth/') && !url.startsWith('/api/platform/')) {
          config.__retried = true;
          if (await refreshSession()) {
            try {
              return await client.request(config);
            } catch (retryError) {
              return Promise.reject(toApiError(retryError, baseURL));
            }
          }
          // The session is gone: the guest pages stop asking the API about it.
          setSignedInHint(false);
        }
      }
      return Promise.reject(toApiError(error, baseURL));
    }
  );

  return client;
}

/** Shared client used for browser calls to `NEXT_PUBLIC_API_URL`. */
export const apiClient = createApiClient();
