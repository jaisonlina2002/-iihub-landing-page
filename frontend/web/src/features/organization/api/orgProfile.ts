/**
 * Client for the organisation / institute profile
 * (`GET` and `PUT /api/org/profile`). The signed-in admin only ever reads and
 * writes their own organisation: the server finds it from the session.
 */

import { markSigningOut } from '@/shared/session/session-ended';
import { setSignedInHint } from '@/shared/session/signedInHint';

import { API_BASE_URL } from '../../../shared/api-client/client';
import type { OrgKind } from '@/features/organization/kind';
import { safeServerText, statusMessage } from '@shared/api/user-message';

/** The one definition of the account kind lives in lib/org/kind.ts. */
export type { OrgKind };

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
  // Added later, so optional: older responses and fixtures simply do not have them.
  mission?: string | null;
  offerings?: string | null;
  pincode?: string | null;
  contactPhone?: string | null;
  twitterUrl?: string | null;
  instagramUrl?: string | null;
  youtubeUrl?: string | null;
  applyUrl?: string | null;
  fundingStage?: string | null;
  businessModel?: string | null;
  affiliation?: string | null;
}

export interface OrgProfileView {
  kind: OrgKind;
  id: string;
  /** The public link: /company/<slug> or /institution/<slug>. */
  slug: string | null;
  name: string;
  type: string;
  domain: string | null;
  status: string;
  verified: boolean;
  statusReason: string | null;
  /** Small image data URLs the admin uploaded; null until they do. */
  logoUrl: string | null;
  coverUrl: string | null;
  profile: OrgProfileFields;
  completeness: { percent: number; missing: string[] };
  /** Institution pages only; empty for organisations. */
  courses?: PublicCourse[];
}

/** What a save sends: text fields as strings (empty clears), years as numbers. */
export type OrgProfilePayload = Partial<{
  [K in keyof OrgProfileFields]: OrgProfileFields[K] extends number | null
    ? number | null
    : string | null;
}>;

export const SIZE_BANDS = ['1-10', '11-50', '51-200', '201-500', '501-1000', '1000+'];
export const FUNDING_STAGES = ['Bootstrapped', 'Pre-seed', 'Seed', 'Series A', 'Series B+', 'Profitable', 'Not applicable'];
export const BUSINESS_MODELS = ['B2B', 'B2C', 'B2B2C', 'Marketplace', 'Non-profit', 'Government'];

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
  404: 'We could not find that page.',
};

async function call<T = OrgProfileView>(
  method: 'GET' | 'PUT',
  body?: OrgProfilePayload | { image: string | null },
  path = '/api/org/profile',
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      credentials: 'include',
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new OrgProfileError('We could not reach the server. Check your connection and try again.');
  }

  let data: { message?: string | string[] } | null = null;
  try {
    data = await response.json();
  } catch {
    // no JSON body
  }

  if (!response.ok) {
    const message = safeServerText(response.status, data?.message);
    throw new OrgProfileError(
      message && response.status !== 401 && response.status !== 403
        ? message
        : (FALLBACKS[response.status] ?? statusMessage(response.status)),
      response.status,
    );
  }
  return data as unknown as T;
}

export const getOrgProfile = () => call('GET');

/** Sets (or, with null, removes) the page's logo or cover banner. */
export const saveOrgLogo = (image: string | null) => call('PUT', { image }, '/api/org/profile/logo');
export const saveOrgCover = (image: string | null) => call('PUT', { image }, '/api/org/profile/cover');

/** One of the organisation's own posts, as the dashboard lists it. */
export interface OrgDashboardPost {
  id: string;
  title: string | null;
  postType: string;
  status: 'draft' | 'published' | string;
  updatedAt: string;
  publishedAt: string | null;
  likes: number;
  comments: number;
  reshares: number;
}

export interface OrgDashboardCreditEntry {
  amount: number;
  reason: string;
  postId: string | null;
  createdAt: string;
}

/** What happened to the organisation (audit_log events and published posts). */
export type OrgActivityKind =
  | 'registered'
  | 'domain_verified'
  | 'approved'
  | 'reinstated'
  | 'rejected'
  | 'suspended'
  | 'post_published';

export interface OrgActivity {
  kind: OrgActivityKind;
  at: string;
  reason?: string | null;
  postId?: string;
  title?: string | null;
}

/**
 * `GET /api/org/dashboard`: real counts for the signed-in admin's own
 * organisation or institution. The server finds the account from the session.
 */
export interface OrgDashboard {
  kind: OrgKind;
  accountId: string;
  /** The signed-in admin. One admin per organisation today. */
  viewer: { name: string; designation: string | null; role: 'admin' };
  members: { active: number };
  /** Newest first. */
  activity: OrgActivity[];
  posts: { published: number; drafts: number };
  engagement: { likes: number; comments: number; reshares: number };
  /** People following the page; null for institutions (they cannot be followed yet). */
  followers: number | null;
  /** Active applications to the account's posts, and how many still wait for a decision. */
  applications: { total: number; pending: number };
  /**
   * People who list this page on their profile, now and in the past: a head
   * count only, including private profiles the admin cannot see. Optional:
   * older API responses do not send it.
   */
  people?: { current: number; past: number };
  /**
   * Institutions: confirmed associations and those waiting for an answer.
   * Null for organisations; missing from older API responses.
   */
  associations?: { active: number; pending: number } | null;
  /** New activity per day for the last 30 days (IST), oldest first, zero-filled. */
  trend: OrgDashboardTrendDay[];
  /** The last 7 days against the 7 before them. */
  week: { current: OrgDashboardWeek; previous: OrgDashboardWeek };
  /** Best-performing recent published posts. */
  topPosts: OrgDashboardTopPost[];
  credits: { balance: number; recent: OrgDashboardCreditEntry[] };
  recentPosts: OrgDashboardPost[];
}

export interface OrgDashboardTrendDay {
  day: string;
  likes: number;
  comments: number;
  reshares: number;
  follows: number;
  posts: number;
  applications: number;
}

export interface OrgDashboardWeek {
  likes: number;
  comments: number;
  reshares: number;
  follows: number;
  posts: number;
  applications: number;
}

export interface OrgDashboardTopPost {
  id: string;
  title: string | null;
  postType: string;
  publishedAt: string | null;
  likes: number;
  comments: number;
  reshares: number;
  score: number;
}

/** Per-post insights for the account's own posts (GET /api/org/post-insights). */
export interface OrgPostInsight {
  likes: number;
  comments: number;
  reshares: number;
  applications: number;
}

export const getPostInsights = (ids: string[]) =>
  call<{ insights: Record<string, OrgPostInsight> }>(
    'GET',
    undefined,
    `/api/org/post-insights?ids=${ids.map(encodeURIComponent).join(',')}`,
  );

export const getOrgDashboard = () =>
  call<OrgDashboard>('GET', undefined, '/api/org/dashboard');

/**
 * `GET /api/org/verification`: where the organisation stands. Verification is
 * by work-email domain only (M2-5-02); only the platform team changes status.
 */
export interface OrgVerification {
  kind: OrgKind;
  status: string;
  verified: boolean;
  domain: string | null;
  statusReason: string | null;
  method: 'work_email_domain';
  registeredAt: string;
  domainVerifiedAt: string | null;
  /** Newest first. */
  history: { kind: Exclude<OrgActivityKind, 'post_published'>; at: string; reason?: string | null }[];
}

export const getOrgVerification = () =>
  call<OrgVerification>('GET', undefined, '/api/org/verification');

/** One public programme row on an institution page. */
export interface PublicCourse {
  name: string;
  type: string;
  duration: string;
  /** The department's name, or null for an institution-wide programme. */
  department: string | null;
}

/** What every signed-in user sees of a page. No dashboard data. */
export interface PublicPage {
  kind: OrgKind;
  id: string;
  slug: string;
  name: string;
  type: string;
  domain: string | null;
  verified: boolean;
  /** Small image data URLs the admin uploaded; null until they do. */
  logoUrl: string | null;
  coverUrl: string | null;
  profile: OrgProfileFields;
  /** True when the viewer is this page's own admin. */
  canManage: boolean;
  /** Institution pages only; empty for organisations. */
  courses: PublicCourse[];
}

export const getPublicPage = (kind: OrgKind, slug: string) =>
  call<PublicPage>('GET', undefined, `/api/pages/${kind}/${encodeURIComponent(slug)}`);

/** Ends the signed-in session (the same route members use). */
export async function signOutOrg(): Promise<void> {
  markSigningOut();
  setSignedInHint(false);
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
