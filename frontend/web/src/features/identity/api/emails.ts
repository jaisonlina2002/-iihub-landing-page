/**
 * Settings -> Emails (`/api/account/emails`): the signed-in person's email
 * addresses. Proving an institution or work address earns the verified tick;
 * the server decides it, the screen only shows it.
 */

import { apiClient } from '../../../shared/api-client/client';

export interface AccountEmail {
  id: string;
  email: string;
  /** The sign-in address. */
  isPrimary: boolean;
  isVerified: boolean;
  verifiedAt: string | null;
  /** Whether this address can earn the verified tick (an institution or work domain). */
  workDomain: boolean;
}

export interface AccountEmails {
  emails: AccountEmail[];
  /** The person's own tick, and the domain that earned it. */
  verified: boolean;
  verifiedDomain: string | null;
}

const BASE = '/api/account/emails';

function parse(data: unknown): AccountEmails {
  const body = (data ?? {}) as Record<string, unknown>;
  const rows = Array.isArray(body.emails) ? body.emails : [];
  return {
    emails: rows
      .filter((r): r is Record<string, unknown> => Boolean(r) && typeof (r as { id?: unknown }).id === 'string')
      .map((r) => ({
        id: r.id as string,
        email: typeof r.email === 'string' ? r.email : '',
        isPrimary: r.isPrimary === true,
        isVerified: r.isVerified === true,
        verifiedAt: typeof r.verifiedAt === 'string' ? r.verifiedAt : null,
        workDomain: r.workDomain === true,
      })),
    verified: body.verified === true,
    verifiedDomain: typeof body.verifiedDomain === 'string' ? body.verifiedDomain : null,
  };
}

export async function fetchEmails(): Promise<AccountEmails> {
  const { data } = await apiClient.get(BASE);
  return parse(data);
}

/** Adds a secondary address; a 6-digit code is sent to it. */
export async function addEmail(email: string): Promise<AccountEmails> {
  const { data } = await apiClient.post(BASE, { email });
  return parse(data);
}

export async function resendEmailCode(id: string): Promise<void> {
  await apiClient.post(`${BASE}/${encodeURIComponent(id)}/resend`);
}

export async function verifyEmail(id: string, code: string): Promise<AccountEmails> {
  const { data } = await apiClient.post(`${BASE}/${encodeURIComponent(id)}/verify`, { code });
  return parse(data);
}

/** Makes a verified address the sign-in email; the current password is re-asked. */
export async function makePrimaryEmail(id: string, password: string): Promise<AccountEmails> {
  const { data } = await apiClient.post(`${BASE}/${encodeURIComponent(id)}/primary`, { password });
  return parse(data);
}

export async function removeEmail(id: string): Promise<AccountEmails> {
  const { data } = await apiClient.delete(`${BASE}/${encodeURIComponent(id)}`);
  return parse(data);
}
