import { apiClient } from '../../../shared/api-client/client';

/** A person as the network lists show them. */
export interface NetworkPerson {
  id: string;
  fullName: string;
  username: string;
  avatarUrl: string | null;
  location: string | null;
  /** The person's verified work-email tick (set by the server only). */
  verified?: boolean;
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
  /** The sender's answer to "How do you know them?", if they gave one. */
  howMet?: HowMetShown | null;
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
  /** You withdrew (or they declined) a request: when you may ask again (ISO). */
  retryAfter?: string;
}

/** Days a sender waits after withdrawing a request (WITHDRAW_COOLDOWN_DAYS on the server). */
export const WITHDRAW_COOLDOWN_DAYS = 7;

const PAGE = 20;

function params(cursor?: string | null, extra: Record<string, string> = {}) {
  const query = new URLSearchParams({ limit: String(PAGE), ...extra });
  if (cursor) query.set('cursor', cursor);
  return query.toString();
}

/** The Connections tab's filters: what you share with a connection; 'none' is "Other connections". */
export type ConnectionCategory = 'college' | 'school' | 'other_education' | 'work' | 'none';
export type PlaceCategory = Exclude<ConnectionCategory, 'none'>;
export type ConnectionSort = 'recent' | 'name';

/** A place you share with one connection (always one of your own places). */
export interface SharedPlace {
  category: PlaceCategory;
  group: string;
  /** Your own name for the place. */
  name: string;
  /** Work only: they work there now. Null for education. */
  current: boolean | null;
  startYear: number | null;
  endYear: number | null;
}

export interface GroupedConnection extends Connection {
  shared: SharedPlace[];
}

export interface ConnectionGroup {
  category: PlaceCategory;
  group: string;
  name: string;
  count: number;
}

/** Each count is distinct people; category and group counts overlap and never add up to the total. */
export interface ConnectionSummary {
  total: number;
  categories: Record<ConnectionCategory, number>;
  groups: ConnectionGroup[];
}

export interface ConnectionFilter {
  category?: ConnectionCategory;
  group?: string;
  q?: string;
  sort?: ConnectionSort;
}

function filterParams(filter: ConnectionFilter): Record<string, string> {
  return Object.fromEntries(Object.entries(filter).filter(([, value]) => value)) as Record<string, string>;
}

export async function fetchConnectionsView(filter: ConnectionFilter, cursor?: string | null) {
  const { data } = await apiClient.get<NetworkPage<GroupedConnection>>(
    `/api/relationships/connections?${params(cursor, filterParams(filter))}`,
  );
  return data;
}

export async function fetchConnectionsSummary(q?: string) {
  const query = q ? `?${new URLSearchParams({ q }).toString()}` : '';
  const { data } = await apiClient.get<ConnectionSummary>(`/api/relationships/connections/summary${query}`);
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

/**
 * Where the caller stands with one person. Calls made in the same moment (every
 * post card on a feed page) are joined into one request to /statuses, so a page of
 * 20 posts costs one call, not 20.
 */
let pending: Map<string, Array<{ resolve: (s: RelationshipStatus) => void; reject: (e: unknown) => void }>> | null = null;
export function fetchRelationshipStatus(userId: string): Promise<RelationshipStatus> {
  return new Promise((resolve, reject) => {
    if (!pending) {
      const batch = new Map<string, Array<{ resolve: (s: RelationshipStatus) => void; reject: (e: unknown) => void }>>();
      pending = batch;
      setTimeout(() => {
        pending = null;
        const ids = Array.from(batch.keys());
        for (let i = 0; i < ids.length; i += 50) {
          const chunk = ids.slice(i, i + 50);
          apiClient
            .get<Record<string, RelationshipStatus>>('/api/relationships/statuses', { params: { ids: chunk.join(',') } })
            .then(({ data }) => chunk.forEach((id) => batch.get(id)!.forEach((w) => w.resolve(data[id] ?? { state: 'none' }))))
            .catch((error: unknown) => chunk.forEach((id) => batch.get(id)!.forEach((w) => w.reject(error))));
        }
      }, 10);
    }
    const waiting = pending.get(userId) ?? [];
    waiting.push({ resolve, reject });
    pending.set(userId, waiting);
  });
}

/** "How do you know them?": work | college | school | i2hub | other. */
export type HowMetKind = 'work' | 'college' | 'school' | 'i2hub' | 'other';

export interface HowMetOption {
  key: string;
  kind: HowMetKind;
  placeId: string | null;
  placeName: string | null;
  /** Shared with the other person (only when their profile is visible to you). */
  shared: boolean;
  /** Years you were both there: "2021–2023". */
  together: string | null;
  /** Your own years there. */
  years: string | null;
}

export interface HowMetContext {
  /** matched: their profile was used; self: only yours (private profile); none: no step. */
  mode: 'matched' | 'self' | 'none';
  options: HowMetOption[];
  recommended: string | null;
}

export interface HowMetAnswer {
  kind: HowMetKind;
  placeId?: string | null;
  placeName?: string | null;
  other?: string;
}

/** What the receiver sees on a request. `check` is only ever set for the receiver. */
export interface HowMetShown {
  kind: HowMetKind;
  placeName: string | null;
  other: string | null;
  check: 'match' | 'none' | null;
}

/** Most characters in the "Other" answer (HOW_MET_OTHER_MAX on the server). */
export const HOW_MET_OTHER_MAX = 100;

export async function fetchHowMetContext(userId: string) {
  const { data } = await apiClient.get<HowMetContext>(`/api/relationships/context/${userId}`);
  return data;
}

export async function sendConnectionRequest(userId: string, howMet?: HowMetAnswer) {
  const { data } = await apiClient.post<{ id: string; status: string }>(
    `/api/relationships/request/${userId}`,
    howMet ? { howMet } : {},
  );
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
/** Ends a connection without blocking; the other person is not told. */
export const removeConnection = (userId: string) => apiClient.delete(`/api/relationships/connection/${userId}`);
export const unblockPerson = (userId: string) => apiClient.delete(`/api/relationships/block/${userId}`);

export async function fetchFollowStatus(orgId: string) {
  const { data } = await apiClient.get<FollowStatus>(`/api/orgs/${orgId}/follow`);
  return data;
}

// Follow from a post card: the server looks the organisation up from the post,
// so the feed never carries an organisation's account id.
export async function fetchPostFollowStatus(postId: string) {
  const { data } = await apiClient.get<FollowStatus>(`/api/orgs/by-post/${postId}/follow`);
  return data;
}
export const followPostOrg = (postId: string) => apiClient.post(`/api/orgs/by-post/${postId}/follow`);
export const unfollowPostOrg = (postId: string) => apiClient.delete(`/api/orgs/by-post/${postId}/follow`);
