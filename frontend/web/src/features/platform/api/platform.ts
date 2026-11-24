import { apiClient, getErrorMessage } from '@/shared/api-client/client';

/** The four statuses an organisation or institution can be reviewed in. */
export const ORG_REVIEW_STATUSES = [
  'pending_approval',
  'approved',
  'rejected',
  'suspended',
] as const;
export type OrgReviewStatus = (typeof ORG_REVIEW_STATUSES)[number];

export type OrgKindParam = 'organization' | 'institution';
export type DecisionAction = 'approve' | 'reject' | 'suspend' | 'reinstate';

export interface ReviewRow {
  kind: OrgKindParam;
  id: string;
  name: string;
  domain: string | null;
  status: string;
  verified: boolean;
  statusReason: string | null;
  createdAt: string;
}

export interface ReviewList {
  page: number;
  pageSize: number;
  items: ReviewRow[];
}

export interface ReviewFilters {
  status?: OrgReviewStatus;
  kind?: OrgKindParam;
  q?: string;
  page?: number;
  pageSize?: number;
}

/** Platform admins have their own door; a 401 here means it expired. */
export class PlatformSessionExpiredError extends Error {}

function messageOf(error: unknown): Error {
  if (
    typeof error === 'object' &&
    error !== null &&
    'status' in error &&
    (error as { status?: number }).status === 401
  ) {
    return new PlatformSessionExpiredError('Your admin session has expired. Sign in again.');
  }
  return new Error(getErrorMessage(error));
}

export async function platformLogin(email: string, password: string): Promise<void> {
  try {
    await apiClient.post('/api/platform/login', {
      email: email.trim().toLowerCase(),
      password,
    });
  } catch (error) {
    throw messageOf(error);
  }
}

export async function platformLogout(): Promise<void> {
  try {
    await apiClient.post('/api/platform/logout');
  } catch {
    // The cookie is cleared by the server; leaving this page is enough.
  }
}

export async function listPlatformOrganisations(filters: ReviewFilters = {}): Promise<ReviewList> {
  try {
    const { data } = await apiClient.get<ReviewList>('/api/platform/organisations', {
      params: filters,
    });
    return data;
  } catch (error) {
    throw messageOf(error);
  }
}

export async function decidePlatformOrganisation(
  kind: OrgKindParam,
  id: string,
  action: DecisionAction,
  reason?: string,
): Promise<void> {
  try {
    await apiClient.post(`/api/platform/organisations/${kind}/${id}/decision`, {
      action,
      ...(needsReason(action) && reason?.trim() ? { reason: reason.trim() } : {}),
    });
  } catch (error) {
    throw messageOf(error);
  }
}

/** Which actions the server allows from each status. */
export function actionsFor(status: string): DecisionAction[] {
  switch (status) {
    case 'pending_approval':
      return ['approve', 'reject'];
    case 'rejected':
      return ['approve'];
    case 'approved':
      return ['suspend'];
    case 'suspended':
      return ['reinstate'];
    default:
      return [];
  }
}

export function needsReason(action: DecisionAction): boolean {
  return action === 'reject' || action === 'suspend';
}
