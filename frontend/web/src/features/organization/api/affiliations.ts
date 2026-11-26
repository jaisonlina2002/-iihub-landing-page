import { apiClient } from '../../../shared/api-client/client';

/** People on organisation and institution pages (LinkedIn-style links). */

export type PageKind = 'organization' | 'institution';

export interface PageRef {
  kind: PageKind;
  id: string;
  slug: string | null;
  name: string;
  logoUrl: string | null;
  city: string | null;
}

export interface PersonOnPage {
  userId: string;
  fullName: string;
  username: string;
  avatarUrl: string | null;
  /** The person's verified work-email tick (set by the server only). */
  verified?: boolean;
  relation: 'employee' | 'student';
  title: string | null;
  current: boolean;
  startYear: number | null;
  endYear: number | null;
}

export interface PeoplePage {
  page: { kind: PageKind; id: string; slug: string | null; name: string };
  /** Everyone linked, including private profiles and under-18s (who are never listed). */
  counts: { current: number; past: number };
  people: PersonOnPage[];
  nextCursor: string | null;
}

export interface AdminPerson extends PersonOnPage {
  linkedAt: string;
}

export interface AdminPeoplePage {
  page: { kind: PageKind; id: string };
  counts: { current: number; past: number };
  people: AdminPerson[];
  nextCursor: string | null;
}

/** Pages a profile entry can link to, by name (2+ characters). */
export async function searchPages(q: string, kind?: PageKind): Promise<PageRef[]> {
  const params = new URLSearchParams({ q });
  if (kind) params.set('kind', kind);
  const { data } = await apiClient.get<{ pages: PageRef[] }>(`/api/affiliations/pages?${params.toString()}`);
  return data.pages;
}

/** A page's People tab (signed-in viewers). */
export async function fetchPagePeople(kind: PageKind, slug: string, cursor?: string | null): Promise<PeoplePage> {
  const params = new URLSearchParams({ limit: '20' });
  if (cursor) params.set('cursor', cursor);
  const { data } = await apiClient.get<PeoplePage>(
    `/api/affiliations/pages/${kind}/${encodeURIComponent(slug)}/people?${params.toString()}`,
  );
  return data;
}

/** Everyone linked to the admin's own page, newest first. */
export async function fetchMyPagePeople(cursor?: string | null): Promise<AdminPeoplePage> {
  const params = new URLSearchParams({ limit: '20' });
  if (cursor) params.set('cursor', cursor);
  const { data } = await apiClient.get<AdminPeoplePage>(`/api/org/people?${params.toString()}`);
  return data;
}

/** Removes a person's claim to work or study at the admin's page. */
export async function removePagePerson(userId: string): Promise<void> {
  await apiClient.delete(`/api/org/people/${encodeURIComponent(userId)}`);
}
