/**
 * Post drafts, kept in this browser until posting exists on the server.
 *
 * Create post saves here and the Feed lists them as drafts, so the screens
 * work end to end without pretending anything was published. Reads and writes
 * are wrapped: storage can be blocked, and a bad value must never break a page.
 */

export interface PostDraft {
  id: string;
  /** One of the 15 post types, for example "Hackathon". */
  type: string;
  title: string;
  body: string;
  tags: string[];
  createdAt: string;
  /** Mentor/guide name typed on the create screen; optional. */
  mentor?: string;
  /**
   * The per-type middle-row values, keyed by the field keys in
   * `post-form.ts` (company, sponsor, stage, ...). Optional so drafts saved
   * before the per-type fields existed still load.
   */
  fields?: Record<string, string>;
}

const KEY = 'iihub.postDrafts.v1';
export const MAX_DRAFTS = 50;

export function loadDrafts(): PostDraft[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (d): d is PostDraft =>
        !!d && typeof d.id === 'string' && typeof d.title === 'string' && typeof d.type === 'string',
    );
  } catch {
    return [];
  }
}

function save(drafts: PostDraft[]): boolean {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(drafts.slice(0, MAX_DRAFTS)));
    return true;
  } catch {
    return false;
  }
}

/** Newest first. Returns false when the browser would not store it. */
export function addDraft(input: Omit<PostDraft, 'id' | 'createdAt'>): boolean {
  const draft: PostDraft = {
    ...input,
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: new Date().toISOString(),
  };
  return save([draft, ...loadDrafts()]);
}

export function removeDraft(id: string): boolean {
  return save(loadDrafts().filter((d) => d.id !== id));
}

/** "Dev, ML ,dev" -> ["dev", "ml"]: lower case, de-duplicated, at most 8. */
export function parseTags(text: string): string[] {
  const tags = text.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
  return tags.filter((t, i) => tags.indexOf(t) === i).slice(0, 8);
}
