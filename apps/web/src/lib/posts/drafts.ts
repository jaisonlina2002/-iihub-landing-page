/**
 * Small helpers for post drafts. Drafts themselves live on the posts service
 * (see api.ts); nothing is kept in the browser any more.
 */

/** "Dev, ML ,dev" -> ["dev", "ml"]: lower case, de-duplicated, at most 8. */
export function parseTags(text: string): string[] {
  const tags = text.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
  return tags.filter((t, i) => tags.indexOf(t) === i).slice(0, 8);
}
