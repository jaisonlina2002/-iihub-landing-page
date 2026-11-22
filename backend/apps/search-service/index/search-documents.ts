/**
 * The documents the search engine may hold.
 *
 * Every field here is either public profile data or a public post field. Email,
 * phone, date of birth, resume content, visibility audiences, contact details
 * of organisations and anything else private are deliberately absent, and the
 * privacy tests fail if one appears. PostgreSQL remains the authority: the
 * request path re-checks every hit before it is shown.
 */

export const MAX_LIST_VALUES = 30;
export const MAX_LIST_VALUE_CHARS = 200;
export const MAX_POST_BODY_CHARS = 20_000;

export interface PersonDocument {
  kind: 'person';
  id: string;
  fullName: string;
  /** Display handle; not searchable (minors are name-only, private are name+usernameSearch). */
  username: string;
  /** Searchable handle for non-minors; omitted for minors. */
  usernameSearch?: string;
  avatarUrl: string | null;
  headline: string | null;
  location: string | null;
  personas: string[];
  schools: string[];
  employers: string[];
  skills: string[];
  verified: boolean;
  private: boolean;
  minor: boolean;
  /** Latest source timestamp in epoch milliseconds; used for reconciliation. */
  searchVersion: number;
  updatedAt: string;
}

export interface PostDocument {
  kind: 'post';
  id: string;
  postType: string;
  title: string | null;
  body: string | null;
  accountType: string;
  accountId: string;
  authorId: string;
  authorName: string;
  authorUsername: string;
  authorAvatarUrl: string | null;
  publishedAt: string;
  searchVersion: number;
  updatedAt: string;
}

export interface OrganisationDocument {
  kind: 'organization' | 'institution';
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  city: string | null;
  verified: boolean;
  industry: string | null;
  searchVersion: number;
  updatedAt: string;
}

export type SearchDocument = PersonDocument | PostDocument | OrganisationDocument;

export interface PersonRow {
  id: string;
  fullName: string;
  username: string;
  avatarUrl: string | null;
  location: string | null;
  accountRole: string[];
  skills: string[];
  verificationBadge: boolean;
  accountType: string;
  accountState: string;
  visibility: string;
  allowAlertMatching: boolean;
  deletedAt: Date | null;
  dateOfBirth: Date | null;
  updatedAt: Date;
  schools: string[];
  employers: string[];
  headline: string | null;
}

export interface PostRow {
  id: string;
  postType: string;
  title: string | null;
  body: string | null;
  accountType: string;
  accountId: string;
  status: string;
  deletedAt: Date | null;
  publishedAt: Date | null;
  updatedAt: Date;
  author: {
    id: string;
    fullName: string;
    username: string;
    avatarUrl: string | null;
  };
}

export interface OrganisationRow {
  id: string;
  legalName: string;
  slug: string | null;
  logoUrl: string | null;
  city: string | null;
  verified: boolean;
  industry: string | null;
  status: string;
  deletedAt: Date | null;
  updatedAt: Date;
}

export interface InstitutionRow {
  id: string;
  name: string;
  slug: string | null;
  logoUrl: string | null;
  city: string | null;
  verified: boolean;
  type: string | null;
  status: string;
  deletedAt: Date | null;
  updatedAt: Date;
}

/** Cleans a list of names for a keyword field: trimmed, deduplicated, capped. */
export function cleanList(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const value of values) {
    const text = value.trim().replace(/\s+/g, ' ').slice(0, MAX_LIST_VALUE_CHARS);
    if (text === '') continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(text);
    if (cleaned.length === MAX_LIST_VALUES) break;
  }
  return cleaned;
}

/** True when the person is under 18, or when age is unknown (privacy baseline). */
export function isMinor(dateOfBirth: Date | null, now: Date = new Date()): boolean {
  if (dateOfBirth === null) return true;
  const eighteenth = new Date(Date.UTC(
    dateOfBirth.getUTCFullYear() + 18,
    dateOfBirth.getUTCMonth(),
    dateOfBirth.getUTCDate(),
  ));
  return now < eighteenth;
}

/**
 * A person is searchable when the account is a live individual and not deleted.
 * Suspended and deleted people are removed. Private profiles are indexed as
 * card fields only (name, username, photo, headline) with private=true and are
 * searchable by name and username only. Under-18s (or unknown age) are indexed
 * with minor=true and findable by name only; query time hides them from
 * signed-out viewers and never uses them in personalised ranking.
 */
export function buildPersonDocument(row: PersonRow, now: Date = new Date()): PersonDocument | null {
  if (row.deletedAt !== null) return null;
  if (row.accountType !== 'individual') return null;
  if (row.accountState !== 'active') return null;

  const minor = isMinor(row.dateOfBirth, now);
  const isPrivate = row.visibility !== 'public';

  const document: PersonDocument = {
    kind: 'person',
    id: row.id,
    fullName: row.fullName,
    username: row.username,
    avatarUrl: row.avatarUrl,
    headline: row.headline,
    location: isPrivate || minor ? null : row.location,
    personas: isPrivate || minor ? [] : cleanList(row.accountRole),
    schools: isPrivate || minor ? [] : cleanList(row.schools),
    employers: isPrivate || minor ? [] : cleanList(row.employers),
    skills: isPrivate || minor ? [] : cleanList(row.skills),
    verified: isPrivate || minor ? false : row.verificationBadge,
    private: isPrivate,
    minor,
    searchVersion: row.updatedAt.getTime(),
    updatedAt: row.updatedAt.toISOString(),
  };
  if (!minor) document.usernameSearch = row.username;
  return document;
}

/** A post is searchable when the feed would show it: published and not deleted. */
export function buildPostDocument(row: PostRow): PostDocument | null {
  if (row.status !== 'published') return null;
  if (row.deletedAt !== null) return null;
  if (row.publishedAt === null) return null;

  return {
    kind: 'post',
    id: row.id,
    postType: row.postType,
    title: row.title,
    body: row.body === null ? null : row.body.slice(0, MAX_POST_BODY_CHARS),
    accountType: row.accountType,
    accountId: row.accountId,
    authorId: row.author.id,
    authorName: row.author.fullName,
    authorUsername: row.author.username,
    authorAvatarUrl: row.author.avatarUrl,
    publishedAt: row.publishedAt.toISOString(),
    searchVersion: Math.max(row.updatedAt.getTime(), row.publishedAt.getTime()),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Organisations appear only when approved and they have a public page. */
export function buildOrganisationDocument(row: OrganisationRow): OrganisationDocument | null {
  if (row.deletedAt !== null) return null;
  if (row.status !== 'approved') return null;
  if (row.slug === null || row.slug === '') return null;

  return {
    kind: 'organization',
    id: row.id,
    name: row.legalName,
    slug: row.slug,
    logoUrl: row.logoUrl,
    city: row.city,
    verified: row.verified,
    industry: row.industry,
    searchVersion: row.updatedAt.getTime(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function buildInstitutionDocument(row: InstitutionRow): OrganisationDocument | null {
  if (row.deletedAt !== null) return null;
  if (row.status !== 'approved') return null;
  if (row.slug === null || row.slug === '') return null;

  return {
    kind: 'institution',
    id: row.id,
    name: row.name,
    slug: row.slug,
    logoUrl: row.logoUrl,
    city: row.city,
    verified: row.verified,
    industry: row.type,
    searchVersion: row.updatedAt.getTime(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Field names that must never reach the index. The list is shared with the
 * mapping test, so adding a private field to a mapping or a document without
 * thinking about the privacy rule fails the build.
 */
export const FORBIDDEN_SEARCH_FIELDS = [
  'email',
  'phone',
  'passwordHash',
  'oauthSub',
  'dateOfBirth',
  'visibilityAudience',
  'visibilityPeople',
  'hideContactInfo',
  'contactEmail',
  'contactPhone',
  'rejectionReason',
  'createdBy',
  'resume',
  'content',
  'termsVersion',
] as const;
