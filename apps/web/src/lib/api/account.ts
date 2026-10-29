/**
 * The signed-in person's account details (`GET /api/auth/me`): who they are to
 * the system, as opposed to what their profile says. Read-only.
 */

import { API_BASE_URL } from './client';

export interface AccountDetails {
  fullName: string;
  email: string;
  phone: string;
  accountType: string;
  emailVerified: boolean;
  /** Sign-up only verifies the email, so this starts false. */
  phoneVerified: boolean;
  createdAt: string;
}

const text = (v: unknown) => (typeof v === 'string' ? v : '');

/** Returns null when the details cannot be read; the page then hides the card. */
export async function getAccountDetails(): Promise<AccountDetails | null> {
  try {
    const response = await fetch(`${API_BASE_URL}/api/auth/me`, { credentials: 'include' });
    if (!response?.ok) return null;
    const data = (await response.json()) as Record<string, unknown> | null;
    if (!data || typeof data.email !== 'string') return null;
    return {
      fullName: text(data.fullName),
      email: data.email,
      phone: text(data.phone),
      accountType: text(data.accountType),
      emailVerified: data.emailVerified === true,
      phoneVerified: data.phoneVerified === true,
      createdAt: text(data.createdAt),
    };
  } catch {
    return null;
  }
}

/* ---------------------------------------------------------------- changes */

/** An error from an account change, with the server's own message when it gave one. */
export class AccountError extends Error {
  readonly status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = 'AccountError';
    this.status = status;
  }
}

async function post<T>(method: 'POST' | 'PATCH', path: string, body: object): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(body),
    });
  } catch {
    throw new AccountError('Cannot reach the server. Check your connection.');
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
    throw new AccountError(
      response.status === 401 && !message
        ? 'Please log in again.'
        : (message ?? 'Something went wrong. Please try again.'),
      response.status,
    );
  }
  return data as T;
}

export type ContactChannel = 'email' | 'phone';

export interface ContactCodeSent {
  channel: ContactChannel;
  /** "verify" = the one already on the account; "change" = a new one. */
  mode: 'verify' | 'change';
  /** Where the code went, masked. */
  sentTo: string;
}

export const updateName = (firstName: string, lastName: string) =>
  post<{ fullName: string }>('PATCH', '/api/account/name', {
    firstName,
    ...(lastName.trim() ? { lastName } : {}),
  });

export const changePassword = (currentPassword: string, newPassword: string) =>
  post<{ message: string }>('POST', '/api/account/password', { currentPassword, newPassword });

/** Verify the current email or mobile (no `value`), or start changing it (`value` + `password`). */
export const sendContactCode = (channel: ContactChannel, value?: string, password?: string) =>
  post<ContactCodeSent>('POST', '/api/account/contact/send-code', {
    channel,
    ...(value ? { value } : {}),
    ...(password ? { password } : {}),
  });

export const verifyContact = (channel: ContactChannel, otp: string) =>
  post<{ email: string; phone: string | null; emailVerified: boolean; phoneVerified: boolean }>(
    'POST',
    '/api/account/contact/verify',
    { channel, otp },
  );
