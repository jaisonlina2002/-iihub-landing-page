/**
 * Client for the privacy settings (`GET` and `PUT /api/profile/privacy`). The
 * signed-in person only ever reads and writes their own settings.
 */

import {
  privacyFromApi,
  privacyToApi,
  type PrivacyValues,
} from '../privacy';

import { API_BASE_URL } from '../../../shared/api-client/client';
import { safeServerText, statusMessage } from '../../../shared/api-client/user-message';

export class PrivacyError extends Error {
  readonly status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = 'PrivacyError';
    this.status = status;
  }
}

const FALLBACKS: Record<number, string> = {
  401: 'Your session has ended. Please sign in again to manage your account.',
  404: 'We could not find your account.',
};

async function call(method: 'GET' | 'PUT', body?: object): Promise<PrivacyValues> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/api/profile/privacy`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      credentials: 'include',
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new PrivacyError('We could not reach the server. Check your connection and try again.');
  }

  let data: { message?: string | string[] } | null = null;
  try {
    data = await response.json();
  } catch {
    // no JSON body
  }

  if (!response.ok) {
    const message = safeServerText(response.status, data?.message);
    throw new PrivacyError(
      message && response.status !== 401
        ? message
        : (FALLBACKS[response.status] ?? statusMessage(response.status)),
      response.status,
    );
  }
  return privacyFromApi(data);
}

export const getPrivacy = () => call('GET');
export const savePrivacy = (values: PrivacyValues) => call('PUT', privacyToApi(values));
