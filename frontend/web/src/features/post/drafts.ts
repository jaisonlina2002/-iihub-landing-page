/**
 * Small helpers for post drafts. Drafts themselves live on the posts service
 * (see api.ts); nothing is kept in the browser any more.
 */

export interface PostDraft {
  id: string;
  /** One of the 16 post types, for example "Hackathon". */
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

/** "Dev, ML ,dev" -> ["dev", "ml"]: lower case, de-duplicated, at most 8. */
export function parseTags(text: string): string[] {
  const tags = text.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
  return tags.filter((t, i) => tags.indexOf(t) === i).slice(0, 8);
}
