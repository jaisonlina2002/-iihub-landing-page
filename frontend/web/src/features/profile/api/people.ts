import { apiClient } from '../../../shared/api-client/client';
import type { NetworkPage, RelationshipStatus } from '../../relationship/api/network';

/** A person in search results. */
export interface PersonHit {
  id: string;
  fullName: string;
  username: string;
  avatarUrl: string | null;
  location: string | null;
  personas: string[];
  /** The person's verified work-email tick. */
  verified?: boolean;
  headline?: string | null;
}

/** An organisation or institution in search results. */
export interface OrgHit {
  id: string;
  kind: 'organization' | 'institution';
  name: string;
  slug: string;
  logoUrl: string | null;
  city: string | null;
  verified: boolean;
}

export interface PostHit {
  id: string;
  postType: string;
  title: string | null;
  excerpt: string | null;
  publishedAt: string;
  author: { displayName: string; avatarUrl: string | null; username: string | null };
}

export type SearchKind = 'people' | 'posts' | 'orgs';

export interface SearchSuggestions {
  people: PersonHit[];
  orgs: OrgHit[];
  posts: PostHit[];
}

export interface PeopleFilters {
  school?: string;
  org?: string;
  city?: string;
}

/** A real person for the feed's discovery cards, with the rank factors kept off the wire. */
export interface DiscoveredPerson {
  id: string;
  name: string;
  username: string;
  avatarUrl: string | null;
  headline: string | null;
  location: string | null;
  bio: string | null;
  skills: string[];
  verified: boolean;
}

export function personHref(username: string): string {
  return `/profile/${encodeURIComponent(username)}`;
}

/** Live platform members by real persona, ranked on the server. */
export async function discoverPeople(role: 'mentor' | 'freelancer' | 'investor') {
  const { data } = await apiClient.get<DiscoveredPerson[]>(`/api/people/discover/${role}`);
  return data;
}

/** The shortest search the server accepts. */
export const SEARCH_MIN_CHARS = 2;

const KIND_MAP = { people: 'people', posts: 'posts', orgs: 'orgs' } as const;

export async function suggestSearch(q: string, signal?: AbortSignal) {
  const { data } = await apiClient.get<SearchSuggestions>(`/api/search/suggest?q=${encodeURIComponent(q)}`, { signal });
  return data;
}

export async function searchKind<T extends SearchKind>(
  kind: T,
  q: string,
  options: { cursor?: string | null; filters?: PeopleFilters; signal?: AbortSignal } = {},
) {
  const query = new URLSearchParams({ q, kind: KIND_MAP[kind], limit: '15' });
  if (options.cursor) query.set('cursor', options.cursor);
  for (const [key, value] of Object.entries(options.filters ?? {})) {
    if (value && value.trim()) query.set(key, value.trim());
  }
  const { data } = await apiClient.get<NetworkPage<T extends 'people' ? PersonHit : T extends 'orgs' ? OrgHit : PostHit>>(
    `/api/search?${query.toString()}`,
    { signal: options.signal },
  );
  return data;
}

/** What the page shows of another person: the whole profile, or only the card. */
export interface PersonProfile {
  id: string;
  username: string;
  fullName: string;
  avatarUrl: string | null;
  isSelf: boolean;
  relationship: RelationshipStatus;
  view: 'full' | 'card';
  /** Latest job title and organisation; shown on the card too. */
  headline?: string | null;
  coverUrl?: string | null;
  location?: string | null;
  bio?: string | null;
  personas?: string[];
  verified?: boolean;
  skills?: string[];
  languages?: { language?: string; level?: string }[];
  certifications?: { name?: string; issuer?: string; year?: number | string | null }[];
  linkedin?: string | null;
  portfolio?: string | null;
  education?: { institution: string; level: string; degree: string | null; startYear: number | null; endYear: number | null; verified: boolean }[];
  experience?: { organisation: string; title: string; startYear: number | null; endYear: number | null; verified: boolean }[];
}

export async function fetchPersonProfile(username: string) {
  const { data } = await apiClient.get<PersonProfile>(`/api/people/${encodeURIComponent(username)}`);
  return data;
}
