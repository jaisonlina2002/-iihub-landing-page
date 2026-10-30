import axios from 'axios';

import { ApiError, getErrorMessage, isApiError } from './client';

/**
 * The backend error body carries a display-ready `message` — a string, or an
 * array of strings when the ValidationPipe rejects a field. The shared
 * interceptor cannot know that, so it keeps the raw axios error as `cause`.
 * This re-wraps the same failure with the server's text when there is one,
 * preserving the status so the UI can still branch on 401/403/404.
 */
export function normalizeApiError(error: unknown): ApiError {
  if (!isApiError(error)) {
    return new ApiError(getErrorMessage(error), { cause: error });
  }

  const cause = error.cause;
  if (cause && axios.isAxiosError(cause)) {
    const message: unknown = cause.response?.data?.message;
    let server: string | null = null;
    if (typeof message === 'string' && message.trim() !== '') {
      server = message;
    } else if (Array.isArray(message) && message.length > 0) {
      server = message
        .filter((m): m is string => typeof m === 'string')
        .join(' · ');
    }
    if (server) {
      return new ApiError(server, {
        status: error.status,
        code: error.code,
        url: error.url,
        cause,
      });
    }
  }
  return error;
}