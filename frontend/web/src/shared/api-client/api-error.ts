import axios from 'axios';

import { ApiError, getErrorMessage, isApiError } from './client';
import { safeServerText } from '@shared/api/user-message';

/**
 * The backend error body usually carries a display-ready `message` — a string,
 * or an array of strings when the ValidationPipe rejects a field — and it is
 * used when it reads as plain language (user-message.ts decides). The shared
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
    // Only a plain-language 4xx message is passed on; 5xx text and anything
    // technical are replaced by the status sentence already on the error.
    const server = safeServerText(error.status, cause.response?.data?.message, ' · ');
    if (server) {
      return new ApiError(server, {
        status: error.status,
        code: error.code,
        url: error.url,
        detail: error.detail,
        cause,
      });
    }
  }
  return error;
}