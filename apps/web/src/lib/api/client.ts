import axios, { type AxiosInstance } from 'axios';

import { refreshSessionOnce } from './sessionRefresh';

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
 * non-`Error` rejection — arrives at the caller as an `ApiError` with a
 * human-readable `message`, so UI code never has to inspect Axios internals.
 */
export class ApiError extends Error {
  readonly status?: number;
  readonly code?: string;
  readonly url?: string;

  constructor(
    message: string,
    options: {
      status?: number;
      code?: string;
      url?: string;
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
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

/** Extracts a display-ready message from anything thrown by the client. */
export function getErrorMessage(error: unknown): string {
  if (isApiError(error)) return error.message;
  if (error instanceof Error) return error.message;
  return 'Unexpected API error';
}

function toApiError(error: unknown, baseURL: string): ApiError {
  if (isApiError(error)) return error;

  if (axios.isAxiosError(error)) {
    const url = error.config?.url ? `${baseURL}${error.config.url}` : baseURL;
    const status = error.response?.status;
    const statusText = error.response?.statusText;

    if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
      return new ApiError(
        `Request to ${url} timed out after ${resolveTimeoutMs()}ms`,
        { code: error.code, url, cause: error }
      );
    }

    if (error.response) {
      return new ApiError(
        `API responded with ${status}${statusText ? ` ${statusText}` : ''} for ${url}`,
        { status, code: error.code, url, cause: error }
      );
    }

    return new ApiError(
      `Cannot reach the API at ${url}. The server refused the connection, ` +
        `the host is unreachable, or the request was blocked by CORS.`,
      { code: error.code, url, cause: error }
    );
  }

  return new ApiError(getErrorMessage(error), { cause: error });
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
      client
        .post('/api/auth/refresh', {}, { headers: { 'x-session-refresh': '1' } })
        .then(() => true)
        .catch(() => false)
    );

  client.interceptors.response.use(
    (response) => response,
    async (error: unknown) => {
      if (axios.isAxiosError(error) && error.response?.status === 401 && error.config) {
        const config = error.config as typeof error.config & { __retried?: boolean };
        const url = config.url ?? '';
        if (!config.__retried && !url.startsWith('/api/auth/')) {
          config.__retried = true;
          if (await refreshSession()) {
            try {
              return await client.request(config);
            } catch (retryError) {
              return Promise.reject(toApiError(retryError, baseURL));
            }
          }
        }
      }
      return Promise.reject(toApiError(error, baseURL));
    }
  );

  return client;
}

/** Shared client used for browser calls to `NEXT_PUBLIC_API_URL`. */
export const apiClient = createApiClient();
