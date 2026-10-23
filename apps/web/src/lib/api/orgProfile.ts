/**
 * Client for the organisation / institute profile
 * (`GET` and `PUT /api/org/profile`). The signed-in admin only ever reads and
 * writes their own organisation: the server finds it from the session.
 */

import { API_BASE_URL } from './client';

export type OrgKind = 'organization' | 'institution';

export interface OrgProfileFields {
  about: string | null;
  city: string | null;
  website: string | null;
  linkedinUrl: string | null;
  contactEmail: string | null;
  tagline: string | null;
  industry: string | null;
  sizeBand: string | null;
  foundedYear: number | null;
  address: string | null;
  state: string | null;
  establishedYear: number | null;
  accreditation: string | null;
}

export interface OrgProfileView {
  kind: OrgKind;
  id: string;
  name: string;
  type: string;
  domain: string | null;
  status: string;
  verified: boolean;
  statusReason: string | null;
  profile: OrgProfileFields;
  completeness: { percent: number; missing: string[] };
}

/** What a save sends: text fields as strings (empty clears), years as numbers. */
export type OrgProfilePayload = Partial<{
  [K in keyof OrgProfileFields]: OrgProfileFields[K] extends number | null
    ? number | null
    : string | null;
}>;

export const SIZE_BANDS = ['1-10', '11-50', '51-200', '201-500', '501-1000', '1000+'];

export class OrgProfileError extends Error {
  readonly status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = 'OrgProfileError';
    this.status = status;
  }
}

const FALLBACKS: Record<number, string> = {
  401: 'Please sign in to your organisation account.',
  403: 'This page is for organisation and institute admins.',
  404: 'We could not find your organisation.',
};

async function call(
  method: 'GET' | 'PUT',
  body?: OrgProfilePayload,
): Promise<OrgProfileView> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/api/org/profile`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      credentials: 'include',
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new OrgProfileError('Cannot reach the server. Check your connection.');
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
    throw new OrgProfileError(
      message && response.status !== 401 && response.status !== 403
        ? message
        : (FALLBACKS[response.status] ?? 'Something went wrong. Please try again.'),
      response.status,
    );
  }
  return data as unknown as OrgProfileView;
}

export const getOrgProfile = () => call('GET');

/** Ends the signed-in session (the same route members use). */
export async function signOutOrg(): Promise<void> {
  try {
    await fetch(`${API_BASE_URL}/api/auth/logout`, {
      method: 'POST',
      credentials: 'include',
    });
  } catch {
    // Nothing to do: the caller leaves the page either way.
  }
}
export const saveOrgProfile = (payload: OrgProfilePayload) => call('PUT', payload);
