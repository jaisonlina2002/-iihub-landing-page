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
  username: string;
  avatarUrl: string | null;
  location: string | null;
  personas: string[];
  schools: string[];
  employers: string[];
  skills: string[];
  verified: boolean;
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
  updatedAt: Date;
  schools: string[];
  employers: string[];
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

/**
 * A person is searchable only when the existing search rule allows it: an
 * active individual, a public profile and alert matching switched on. A
 * suspended, deleted or private person is removed from the index, and the
 * request-time privacy check would hide a stale copy anyway.
 */
export function buildPersonDocument(row: PersonRow): PersonDocument | null {
  if (row.deletedAt !== null) return null;
  if (row.accountType !== 'individual') return null;
  if (row.accountState !== 'active') return null;
  if (row.visibility !== 'public') return null;
  if (!row.allowAlertMatching) return null;

  return {
    kind: 'person',
    id: row.id,
    fullName: row.fullName,
    username: row.username,
    avatarUrl: row.avatarUrl,
    location: row.location,
    personas: cleanList(row.accountRole),
    schools: cleanList(row.schools),
    employers: cleanList(row.employers),
    skills: cleanList(row.skills),
    verified: row.verificationBadge,
    searchVersion: row.updatedAt.getTime(),
    updatedAt: row.updatedAt.toISOString(),
  };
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
