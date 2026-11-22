import { apiClient } from '../../../shared/api-client/client';

/**
 * Custom alerts a person builds for themselves. Every condition is optional,
 * all of them must hold, and each list means "any of these" (except
 * `keywordsAll`, which means "all of these words").
 */
export interface AlertConditions {
  school?: { me?: boolean; ids?: string[] };
  org?: { ids: string[] };
  /** Where the POST is, by city or by state (lower-case names). */
  place?: { cities?: string[]; states?: string[] };
  /** The post is by an organisation the person follows. */
  following?: true;
  /** The author's own city. */
  city?: { me?: boolean; names?: string[] };
  roles?: string[];
  skills?: string[];
  postTypes?: string[];
  tags?: string[];
  keywords?: string[];
  keywordsAll?: string[];
}

export interface Alert {
  id: string;
  name: string;
  enabled: boolean;
  /** Always true: every match appears in the notifications. */
  bell: boolean;
  /** Goes into the daily email digest. */
  email: boolean;
  conditions: AlertConditions;
  /** What the person typed when they made it. */
  originalQuery?: string | null;
  createdAt: string;
  /** How many posts it has matched (newest 60 days), and when it last did. */
  matchCount?: number;
  lastMatchedAt?: string | null;
}

export interface AlertList {
  items: Alert[];
  /** Up to `alerts` alerts in all, and up to `email` of them in the daily digest. */
  limits: { alerts: number; email: number };
  /** The names behind the school and organisation ids in the alerts. */
  labels: { school: Record<string, string>; org: Record<string, string> };
}

export interface Place {
  id: string;
  name: string;
  city: string | null;
}

export type PlaceKind = 'school' | 'org';

/** What the sentence was read as. `ignored` is what could not be used, and why. */
export interface ParsedAlert {
  conditions: AlertConditions;
  understood: { kind: string; label: string; values: string[] }[];
  ignored: { text: string; reason: string; level: 'info' | 'unsupported' }[];
  suggestedName: string;
}

/** One post that matched one of the person's alerts. */
export interface AlertMatchItem {
  id: string;
  matchedAt: string;
  /** Already sent in a daily digest. */
  emailed: boolean;
  /** A notification was written for it (not when the person turned the whole bell off). */
  inBell: boolean;
  alert: { id: string; name: string; email: boolean };
  post: { id: string; title: string | null; excerpt: string | null; postType: string; publishedAt: string | null; by: string };
}

export interface AlertHistoryPage {
  items: AlertMatchItem[];
  nextCursor: string | null;
}

export async function listAlerts() {
  const { data } = await apiClient.get<AlertList>('/api/notification-rules');
  return data;
}

export async function parseAlert(text: string) {
  const { data } = await apiClient.post<ParsedAlert>('/api/notification-rules/parse', { text });
  return data;
}

export async function fetchAlertHistory(options: { ruleId?: string; cursor?: string | null } = {}) {
  const query = new URLSearchParams({ limit: '20' });
  if (options.ruleId) query.set('ruleId', options.ruleId);
  if (options.cursor) query.set('cursor', options.cursor);
  const { data } = await apiClient.get<AlertHistoryPage>(`/api/notification-rules/history?${query.toString()}`);
  return data;
}

export async function createAlert(input: {
  name: string;
  conditions: AlertConditions;
  bell?: boolean;
  email?: boolean;
  originalQuery?: string;
}) {
  const { data } = await apiClient.post<Alert>('/api/notification-rules', input);
  return data;
}

export async function updateAlert(
  id: string,
  patch: { name?: string; conditions?: AlertConditions; enabled?: boolean; bell?: boolean; email?: boolean; originalQuery?: string },
) {
  const { data } = await apiClient.put<Alert>(`/api/notification-rules/${id}`, patch);
  return data;
}

export const deleteAlert = (id: string) => apiClient.delete(`/api/notification-rules/${id}`);

export async function lookupPlaces(kind: PlaceKind, q: string) {
  const { data } = await apiClient.get<{ items: Place[] }>(
    `/api/notification-rules/lookup?kind=${kind}&q=${encodeURIComponent(q)}`,
  );
  return data.items;
}
