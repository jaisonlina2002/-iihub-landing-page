/**
 * Applications between individuals and entity posts: what the detail page
 * renders, the individual's own list, and the receiving org/institution's list.
 */

import { API_BASE_URL } from '../../../shared/api-client/client';
import { safeServerText, statusMessage } from '@shared/api/user-message';

export type ApplicationStatus = 'submitted' | 'shortlisted' | 'rejected' | 'withdrawn';

export interface ApplicationState {
  /** Entity post + published + this viewer is an individual. */
  applicable: boolean;
  applied: boolean;
  status: ApplicationStatus | null;
  /** applyBy has passed for this post. */
  closed: boolean;
  /** The applicant has a profile resume (required to apply). */
  hasResume: boolean;
}

export interface SentApplication {
  id: string;
  postId: string;
  title: string | null;
  summary?: string | null;
  postType: string;
  ownerKind: 'organization' | 'institution' | 'individual';
  ownerName: string | null;
  note: string | null;
  status: ApplicationStatus;
  appliedAt: string;
  updatedAt: string;
}

export interface ReceivedApplication {
  id: string;
  postId: string;
  postTitle: string | null;
  postSummary?: string | null;
  postType: string;
  applicantName: string | null;
  applicantUsername: string | null;
  applicantAvatarUrl?: string | null;
  applicantSummary?: string | null;
  note: string | null;
  status: ApplicationStatus;
  appliedAt: string;
  updatedAt: string;
  hasResume: boolean;
}

export class ApplicationsError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = 'ApplicationsError';
    this.status = status;
  }
}

const FALLBACKS: Record<number, string> = {
  401: 'Please sign in first.',
  403: 'Only individuals can apply to posts.',
};

async function call<T>(path: string, init: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { ...init, credentials: 'include' });
  } catch {
    throw new ApplicationsError('Cannot reach the server. Check your connection.');
  }

  let data: { message?: string } | null = null;
  try {
    data = (await response.json()) as { message?: string } | null;
  } catch {
    // no JSON body
  }

  if (!response.ok) {
    // The screen's own sentence for this status wins; otherwise the server's
    // text only when it reads like one for people, never a raw technical line.
    throw new ApplicationsError(
      FALLBACKS[response.status] ??
        safeServerText(response.status, data?.message) ??
        statusMessage(response.status),
      response.status,
    );
  }
  return data as unknown as T;
}

export const applicationState = (postId: string) =>
  call<ApplicationState>(`/api/applications/state?postId=${encodeURIComponent(postId)}`, {
    method: 'GET',
  });

export const createApplication = (postId: string, note?: string) =>
  call<{ status: ApplicationStatus }>('/api/applications', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ postId, note: note?.trim() ? note.trim() : undefined }),
  });

export const listSentApplications = () =>
  call<{ applications: SentApplication[] }>('/api/applications/sent', { method: 'GET' });

export const withdrawApplication = (id: string) =>
  call<{ id: string; status: ApplicationStatus }>(
    `/api/applications/${encodeURIComponent(id)}/withdraw`,
    { method: 'POST' },
  );

export const listReceivedApplications = () =>
  call<{ applications: ReceivedApplication[] }>('/api/applications/received', { method: 'GET' });

export const setApplicationStatus = (id: string, status: 'shortlisted' | 'rejected') =>
  call<{ id: string; status: ApplicationStatus }>(
    `/api/applications/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status }),
    },
  );

/** Where the admin downloads the applicant's stored resume. */
export const applicationResumeUrl = (id: string) =>
  `${API_BASE_URL}/api/applications/${encodeURIComponent(id)}/resume`;
