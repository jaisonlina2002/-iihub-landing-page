/**
 * The author's edited repository URLs, kept in this browser until the posts
 * API can hold them.
 *
 * Everything here degrades quietly: no window (server render), a full
 * localStorage or malformed JSON all mean "nothing saved", never a crash.
 */

/** The author's repository anchors for one post, as they saved them. */
export interface RepoUrls {
  github: string;
  drive: string;
}

const REPO_KEY = 'iihub:post:repos';

function readAll<T>(key: string): Record<string, T> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return parsed !== null && typeof parsed === 'object' ? (parsed as Record<string, T>) : null;
  } catch {
    return null;
  }
}

function writeAll(key: string, value: Record<string, unknown>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode or a full quota: the save holds for this page only; it
    // cannot be remembered across reloads.
  }
}

/** The repository URLs the author saved for this post, or null. */
export function savedRepoUrls(postId: string): RepoUrls | null {
  const saved = readAll<RepoUrls>(REPO_KEY)?.[postId];
  if (!saved || typeof saved.github !== 'string' || typeof saved.drive !== 'string') return null;
  return { github: saved.github, drive: saved.drive };
}

/** Persists the author's repository anchors for this post. */
export function saveRepoUrls(postId: string, urls: RepoUrls): void {
  writeAll(REPO_KEY, { ...(readAll<RepoUrls>(REPO_KEY) ?? {}), [postId]: urls });
}
