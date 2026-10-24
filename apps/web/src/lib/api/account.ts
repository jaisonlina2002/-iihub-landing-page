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
      createdAt: text(data.createdAt),
    };
  } catch {
    return null;
  }
}
