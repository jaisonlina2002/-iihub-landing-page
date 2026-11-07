import { apiClient } from './client';

/** A person as the network lists show them. */
export interface NetworkPerson {
  id: string;
  fullName: string;
  username: string;
  avatarUrl: string | null;
  location: string | null;
}

export interface NetworkPage<T> {
  items: T[];
  /** Pass back as `cursor` for the next page; null on the last page. */
  nextCursor: string | null;
}

export interface Connection {
  id: string;
  since: string;
  user: NetworkPerson;
}

export interface PendingRequest {
  id: string;
  requestedAt: string;
  user: NetworkPerson;
}

export interface FollowedOrg {
  id: string;
  since: string;
  org: { id: string; name: string; slug: string | null; logoUrl: string | null; tagline: string | null };
}

/** Why someone is suggested: a shared college, a shared organisation, a mutual connection, the same city. */
export type SuggestionReason = 'school' | 'org' | 'mutual' | 'city';

export interface Suggestion {
  user: NetworkPerson;
  reasons: SuggestionReason[];
}

/** `reason` is set when there are no suggestions for a known cause (no date of birth, under 18). */
export interface Suggestions {
  items: Suggestion[];
  reason?: 'unavailable' | 'no_dob' | 'age';
}

export interface BlockedPerson {
  id: string;
  since: string;
  user: NetworkPerson;
}

export interface FollowStatus {
  following: boolean;
  /** Only individual accounts can follow an organisation. */
  canFollow: boolean;
}

/** Where the signed-in person stands with one other person. */
export type RelationshipState = 'self' | 'none' | 'outgoing' | 'incoming' | 'connected' | 'blocked';

export interface RelationshipStatus {
  state: RelationshipState;
  /** The connection id, when there is one (needed to accept, decline or withdraw). */
  id?: string;
}

const PAGE = 20;

function params(cursor?: string | null, extra: Record<string, string> = {}) {
  const query = new URLSearchParams({ limit: String(PAGE), ...extra });
  if (cursor) query.set('cursor', cursor);
  return query.toString();
}

export async function fetchConnections(cursor?: string | null) {
  const { data } = await apiClient.get<NetworkPage<Connection>>(`/api/relationships?${params(cursor)}`);
  return data;
}

export async function fetchPending(direction: 'incoming' | 'outgoing', cursor?: string | null) {
  const { data } = await apiClient.get<NetworkPage<PendingRequest>>(
    `/api/relationships/pending?${params(cursor, { direction })}`,
  );
  return data;
}

export async function fetchFollowing(cursor?: string | null) {
  const { data } = await apiClient.get<NetworkPage<FollowedOrg>>(`/api/orgs/following?${params(cursor)}`);
  return data;
}

export async function fetchRelationshipStatus(userId: string) {
  const { data } = await apiClient.get<RelationshipStatus>(`/api/relationships/status/${userId}`);
  return data;
}

export async function sendConnectionRequest(userId: string) {
  const { data } = await apiClient.post<{ id: string; status: string }>(`/api/relationships/request/${userId}`);
  return data;
}

export const acceptConnection = (id: string) => apiClient.post(`/api/relationships/${id}/accept`);
export const declineConnection = (id: string) => apiClient.post(`/api/relationships/${id}/decline`);
export const withdrawConnection = (id: string) => apiClient.post(`/api/relationships/${id}/withdraw`);
export const unfollowOrg = (orgId: string) => apiClient.delete(`/api/orgs/${orgId}/follow`);
export const followOrg = (orgId: string) => apiClient.post(`/api/orgs/${orgId}/follow`);

export async function fetchSuggestions() {
  const { data } = await apiClient.get<Suggestions>('/api/relationships/suggestions?limit=10');
  return data;
}

export async function fetchBlocked(cursor?: string | null) {
  const { data } = await apiClient.get<NetworkPage<BlockedPerson>>(`/api/relationships/blocked?${params(cursor)}`);
  return data;
}

export const blockPerson = (userId: string) => apiClient.post(`/api/relationships/block/${userId}`);
export const unblockPerson = (userId: string) => apiClient.delete(`/api/relationships/block/${userId}`);

export async function fetchFollowStatus(orgId: string) {
  const { data } = await apiClient.get<FollowStatus>(`/api/orgs/${orgId}/follow`);
  return data;
}
