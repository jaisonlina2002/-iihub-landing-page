/**
 * Client for the privacy settings (`GET` and `PUT /api/profile/privacy`). The
 * signed-in person only ever reads and writes their own settings.
 */

import {
  privacyFromApi,
  privacyToApi,
  type PrivacyValues,
} from '../profile/privacy';

import { API_BASE_URL } from './client';

export class PrivacyError extends Error {
  readonly status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = 'PrivacyError';
    this.status = status;
  }
}

const FALLBACKS: Record<number, string> = {
  401: 'Please log in to manage your account.',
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
    throw new PrivacyError('Cannot reach the server. Check your connection.');
  }

  let data: { message?: string | string[] } | null = null;
  try {
    data = await response.json();
  } catch {
    // no JSON body
  }

  if (!response.ok) {
    const raw = data?.message;
    const message = Array.isArray(raw) ? raw.join(', ') : raw;
    throw new PrivacyError(
      message && response.status !== 401
        ? message
        : (FALLBACKS[response.status] ?? 'Something went wrong. Please try again.'),
      response.status,
    );
  }
  return privacyFromApi(data);
}

export const getPrivacy = () => call('GET');
export const savePrivacy = (values: PrivacyValues) => call('PUT', privacyToApi(values));
