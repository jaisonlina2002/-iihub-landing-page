/**
 * Mock store for an organisation's page posts and openings.
 *
 * Frontend only: everything lives in this browser's localStorage, one list per
 * page (keyed by the page slug, or the name when there is no slug yet). The
 * functions are async on purpose, like lib/org/invitations.ts, so that when the
 * backend is ready only the bodies change to fetch calls and the components
 * stay as they are.
 */

export const POST_MAX = 1000;
export const OPENING_TITLE_MAX = 120;
export const OPENING_DESCRIPTION_MAX = 1000;

export type OpeningKind = 'job' | 'internship' | 'challenge';

export const OPENING_KIND_LABELS: Record<OpeningKind, string> = {
  job: 'Job',
  internship: 'Internship',
  challenge: 'Challenge',
};

export interface OrgPostItem {
  id: string;
  body: string;
  createdAt: string;
}

export interface OrgOpening {
  id: string;
  kind: OpeningKind;
  title: string;
  location: string;
  description: string;
  createdAt: string;
}

export interface NewOpening {
  kind: OpeningKind;
  title: string;
  location?: string;
  description?: string;
}

const postsKey = (scope: string) => `iihub.mock.org.posts.${scope}`;
const openingsKey = (scope: string) => `iihub.mock.org.openings.${scope}`;

function read<T>(key: string): T[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T[]) : [];
  } catch {
    return [];
  }
}

function write<T>(key: string, list: T[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(list));
  } catch {
    // Storage full or blocked: the mock just does not persist.
  }
}

function newId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/* Posts ---------------------------------------------------------------- */

export async function listOrgPosts(scope: string): Promise<OrgPostItem[]> {
  return read<OrgPostItem>(postsKey(scope));
}

export async function createOrgPost(scope: string, body: string): Promise<OrgPostItem> {
  const text = body.trim();
  if (!text) throw new Error('Write something before you post.');
  if (text.length > POST_MAX) throw new Error(`A post can be up to ${POST_MAX} characters.`);
  const post: OrgPostItem = { id: newId(), body: text, createdAt: new Date().toISOString() };
  write(postsKey(scope), [post, ...read<OrgPostItem>(postsKey(scope))]);
  return post;
}

export async function deleteOrgPost(scope: string, id: string): Promise<void> {
  write(
    postsKey(scope),
    read<OrgPostItem>(postsKey(scope)).filter((p) => p.id !== id),
  );
}

/* Openings ------------------------------------------------------------- */

export async function listOpenings(scope: string): Promise<OrgOpening[]> {
  return read<OrgOpening>(openingsKey(scope));
}

export async function createOpening(scope: string, input: NewOpening): Promise<OrgOpening> {
  const title = input.title.trim();
  const description = (input.description ?? '').trim();
  if (!title) throw new Error('Give the opening a title.');
  if (title.length > OPENING_TITLE_MAX) {
    throw new Error(`The title can be up to ${OPENING_TITLE_MAX} characters.`);
  }
  if (description.length > OPENING_DESCRIPTION_MAX) {
    throw new Error(`The description can be up to ${OPENING_DESCRIPTION_MAX} characters.`);
  }
  const opening: OrgOpening = {
    id: newId(),
    kind: input.kind,
    title,
    location: (input.location ?? '').trim(),
    description,
    createdAt: new Date().toISOString(),
  };
  write(openingsKey(scope), [opening, ...read<OrgOpening>(openingsKey(scope))]);
  return opening;
}

export async function removeOpening(scope: string, id: string): Promise<void> {
  write(
    openingsKey(scope),
    read<OrgOpening>(openingsKey(scope)).filter((o) => o.id !== id),
  );
}