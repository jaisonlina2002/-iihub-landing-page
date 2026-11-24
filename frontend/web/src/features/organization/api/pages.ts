import { apiClient } from '@/shared/api-client/client';

/**
 * The newest approved institution and organisation pages, for the home
 * screen's "Institutes & Labs" card.
 *
 *   GET /api/pages?limit=4
 *   200 { "pages": [{ "kind": "institution" | "organization", "slug", "name",
 *                     "type", "city", "verified", "logoUrl" }] }
 */

export interface PageListItem {
  kind: 'institution' | 'organization';
  slug: string;
  name: string;
  type: string;
  city: string | null;
  verified: boolean;
  logoUrl: string | null;
}

/** Where a page opens in the web app (organisations are "company" pages). */
export function pageHref(item: Pick<PageListItem, 'kind' | 'slug'>): string {
  return `/${item.kind === 'institution' ? 'institution' : 'company'}/${encodeURIComponent(item.slug)}`;
}

/** Up to two letters for the tile: "IIT Patna Agritech" gives "IP". */
export function pageInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '·';
  const letters = words.length === 1 ? words[0].slice(0, 2) : words[0][0] + words[1][0];
  return letters.toUpperCase();
}

/** Reads the list leniently: anything that is not a well-formed page is skipped. */
export function parsePageList(data: unknown): PageListItem[] {
  const list = (data as { pages?: unknown } | null)?.pages;
  if (!Array.isArray(list)) return [];
  const out: PageListItem[] = [];
  for (const raw of list) {
    if (typeof raw !== 'object' || raw === null) continue;
    const r = raw as Record<string, unknown>;
    if ((r['kind'] !== 'institution' && r['kind'] !== 'organization') || typeof r['slug'] !== 'string' || r['slug'] === '' || typeof r['name'] !== 'string' || r['name'] === '') continue;
    out.push({
      kind: r['kind'],
      slug: r['slug'],
      name: r['name'],
      type: typeof r['type'] === 'string' ? r['type'] : '',
      city: typeof r['city'] === 'string' && r['city'] !== '' ? r['city'] : null,
      verified: r['verified'] === true,
      logoUrl: typeof r['logoUrl'] === 'string' && r['logoUrl'] !== '' ? r['logoUrl'] : null,
    });
  }
  return out;
}

/** The list, or an empty one when it cannot be read (the card then simply stays out of the way). */
export async function fetchPageList(limit = 4): Promise<PageListItem[]> {
  try {
    const { data } = await apiClient.get(`/api/pages?limit=${limit}`);
    return parsePageList(data);
  } catch {
    return [];
  }
}
