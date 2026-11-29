/**
 * The signed-in person's account details (`GET /api/auth/me`): who they are to
 * the system, as opposed to what their profile says. Read-only.
 */

import { apiClient, API_BASE_URL } from '../../../shared/api-client/client';
import { safeServerText, statusMessage } from '@shared/api/user-message';

export interface AccountDetails {
  fullName: string;
  email: string;
  phone: string;
  accountType: string;
  emailVerified: boolean;
  /** The verified work-email tick (a proved institution or work email). */
  verified?: boolean;
  /** Sign-up only verifies the email, so this starts false. */
  phoneVerified: boolean;
  createdAt: string;
  /** "YYYY-MM-DD", or "" when not added. Private to the person. */
  dateOfBirth: string;
  /** False for accounts that sign in with Google only - a password can be set. */
  hasPassword: boolean;
  /** "email" or "google". */
  authProvider: string;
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
      verified: data.verified === true,
      phoneVerified: data.phoneVerified === true,
      createdAt: text(data.createdAt),
      dateOfBirth: text(data.dateOfBirth),
      hasPassword: data.hasPassword === true,
      authProvider: text(data.authProvider),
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

async function post<T>(method: 'POST' | 'PATCH' | 'PUT', path: string, body: object): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(body),
    });
  } catch {
    throw new AccountError('We could not reach the server. Check your connection and try again.');
  }

  let data: { message?: string | string[] } | null = null;
  try {
    data = await response.json();
  } catch {
    // no JSON body
  }
  if (!response.ok) {
    const message = safeServerText(response.status, data?.message);
    throw new AccountError(
      response.status === 401 && !message
        ? 'Your session has ended. Please sign in again.'
        : (message ?? statusMessage(response.status)),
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

/** Sets the date of birth ("YYYY-MM-DD"). The server locks it after the first week. */
export const setDateOfBirth = (dateOfBirth: string) =>
  post<{ dateOfBirth: string }>('PUT', '/api/account/date-of-birth', { dateOfBirth });

/** Erases the account for good. Needs the word DELETE, and the password when the account has one. */
export const deleteAccount = (password?: string) =>
  post<{ deleted: boolean }>('POST', '/api/account/delete', { confirm: 'DELETE', ...(password ? { password } : {}) });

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

/* ----------------------------------------------------------- typeahead */

/** One platform member the create form's team-member field can tag. */
export interface AccountSuggestion {
  /** The account id: what a post's Team members stores for a platform member. */
  id: string;
  username: string;
  fullName: string;
  avatarUrl: string | null;
  /** The institution they study or work at; null when the profile does not say. */
  affiliation: string | null;
}

/**
 * Platform members matching `query` (`GET /api/account/suggest`), for the
 * create form's person typeahead (Team members, Faculty mentor, Thesis
 * guide). A blank or one-character query never reaches the server, and any
 * failure answers with an empty list - the field then shows "No users found"
 * and keeps nothing it could not confirm.
 */
export async function suggestAccounts(query: string): Promise<AccountSuggestion[]> {
  try {
    return await searchAccounts(query);
  } catch {
    return [];
  }
}

/** The same search, but a failed request throws, so the caller can say the search failed. */
export async function searchAccounts(query: string): Promise<AccountSuggestion[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const { data } = await apiClient.get<{ results?: unknown }>('/api/account/suggest', {
    params: { q },
  });
  const rows = Array.isArray(data?.results) ? data.results : [];
  return rows
    .filter((row): row is Record<string, unknown> => typeof row === 'object' && row !== null)
    .map((row) => ({
      id: typeof row.id === 'string' ? row.id : '',
      username: typeof row.username === 'string' ? row.username : '',
      fullName: typeof row.fullName === 'string' ? row.fullName : '',
      avatarUrl: typeof row.avatarUrl === 'string' ? row.avatarUrl : null,
      affiliation: typeof row.affiliation === 'string' ? row.affiliation : null,
    }))
    .filter((row) => row.fullName !== '');
}
