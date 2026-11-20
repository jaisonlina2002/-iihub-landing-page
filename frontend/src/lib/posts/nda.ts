/**
 * The viewer's NDA record for a post, and the author's edited repository
 * URLs, kept in this browser until the posts API can hold them.
 *
 * The NDA record answers "have I already signed, and did that spend tokens?"
 * so the Code & Document Hub can unlock without asking twice and can show the
 * deduction. When the NDA endpoint exists it becomes the authority again and
 * the local record only mirrors the signature for this browser.
 *
 * Everything here degrades quietly: no window (server render), a full
 * localStorage or malformed JSON all mean "no record", never a crash — the
 * worst case is the lock asking once more.
 */

/** One signed NDA: who signed, when, and what that spend took. */
export interface NdaRecord {
  /** The electronic signature the viewer typed. */
  signature: string;
  /** ISO timestamp of the signing. */
  signedAt: string;
  /** Tokens that signing spent here (0 when a server endpoint spent them). */
  tokensSpent: number;
}

/** The author's repository anchors for one post, as they saved them. */
export interface RepoUrls {
  github: string;
  drive: string;
}

const NDA_KEY = 'iihub:nda:signed';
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
    // Private mode or a full quota: the session still unlocks, it just
    // cannot remember across reloads.
  }
}

/** This browser's NDA record for the post, or null when it never signed. */
export function ndaRecordFor(postId: string): NdaRecord | null {
  const record = readAll<NdaRecord>(NDA_KEY)?.[postId];
  return record && typeof record.signature === 'string' ? record : null;
}

/** Remembers the signing (and, when the client spent them, the tokens). */
export function recordNdaSignature(postId: string, signature: string, tokensSpent: number): NdaRecord {
  const record: NdaRecord = { signature, signedAt: new Date().toISOString(), tokensSpent };
  writeAll(NDA_KEY, { ...(readAll<NdaRecord>(NDA_KEY) ?? {}), [postId]: record });
  return record;
}

/** Tokens every local NDA signing has spent, so a balance check can subtract them. */
export function ndaTokensSpent(): number {
  const all = readAll<NdaRecord>(NDA_KEY) ?? {};
  return Object.values(all).reduce(
    (sum, record) => sum + (record && typeof record.tokensSpent === 'number' ? record.tokensSpent : 0),
    0,
  );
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
