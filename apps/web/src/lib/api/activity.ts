import { apiClient } from '@/lib/api/client';

/**
 * The signed-in person's own activity on I2HUB, newest first.
 *
 *   GET /api/me/activity                  posts they published, liked, reshared or commented on
 *   GET /api/me/activity?kind=published   only the posts they published (for the resume export)
 *
 * It is always the caller's own: the server takes the person from the session
 * and the call accepts no user id, so another person's profile can never show it.
 */

export type ActivityKind = 'published' | 'liked' | 'reshared' | 'commented';

export interface ActivityItem {
  kind: ActivityKind;
  postId: string;
  title: string | null;
  postType: string;
  at: string;
  /** Only on the person's own published posts: the short description. */
  excerpt?: string | null;
  /** Only on the person's own published posts: the type-specific fields they filled in. */
  details?: Record<string, string>;
}

const KINDS: readonly string[] = ['published', 'liked', 'reshared', 'commented'];

/** Reads the list leniently: anything that is not a well-formed item is dropped, never guessed at. */
export function parseActivity(raw: unknown): ActivityItem[] {
  const list = (raw as { items?: unknown } | null)?.items;
  if (!Array.isArray(list)) return [];
  const items: ActivityItem[] = [];
  for (const entry of list) {
    if (typeof entry !== 'object' || entry === null) continue;
    const e = entry as Record<string, unknown>;
    if (
      typeof e['kind'] !== 'string' || !KINDS.includes(e['kind']) ||
      typeof e['postId'] !== 'string' ||
      typeof e['postType'] !== 'string' ||
      typeof e['at'] !== 'string' || Number.isNaN(Date.parse(e['at']))
    ) {
      continue;
    }
    const details: Record<string, string> = {};
    if (typeof e['details'] === 'object' && e['details'] !== null && !Array.isArray(e['details'])) {
      for (const [key, value] of Object.entries(e['details'] as Record<string, unknown>)) {
        if (typeof value === 'string') details[key] = value;
      }
    }
    items.push({
      kind: e['kind'] as ActivityKind,
      postId: e['postId'],
      title: typeof e['title'] === 'string' ? e['title'] : null,
      postType: e['postType'],
      at: e['at'],
      ...(typeof e['excerpt'] === 'string' ? { excerpt: e['excerpt'] } : {}),
      ...(Object.keys(details).length > 0 ? { details } : {}),
    });
  }
  return items;
}

/** The newest actions, or null when they cannot be read (the screen then says so; it never shows made-up rows). */
export async function fetchActivity(limit = 20): Promise<ActivityItem[] | null> {
  try {
    const { data } = await apiClient.get('/api/me/activity', { params: { limit } });
    return parseActivity(data);
  } catch {
    return null;
  }
}

/** The posts the person published, newest first, or null when they cannot be read. */
export async function fetchPublishedPosts(limit = 10): Promise<ActivityItem[] | null> {
  try {
    const { data } = await apiClient.get('/api/me/activity', { params: { kind: 'published', limit } });
    return parseActivity(data);
  } catch {
    return null;
  }
}

/** "5 min ago", "3 h ago", "2 d ago", then the date. */
export function relativeTime(iso: string, now: Date = new Date()): string {
  const seconds = Math.max(0, Math.round((now.getTime() - Date.parse(iso)) / 1000));
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
  if (seconds < 7 * 86400) return `${Math.floor(seconds / 86400)} d ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}
