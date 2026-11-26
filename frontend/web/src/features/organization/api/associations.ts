import { apiClient } from '../../../shared/api-client/client';

/**
 * Institution associations: a consented relationship between a person and an
 * institution (Institution Workspace step 3). Either side starts it and the
 * other agrees. The institution side lives under /api/institution/associations,
 * the person's under /api/associations.
 */

export const RELATIONSHIP_TYPES = [
  'current_student',
  'alumni',
  'research_scholar',
  'faculty',
  'visiting_student',
  'other',
] as const;
export type RelationshipType = (typeof RELATIONSHIP_TYPES)[number];
export type AssociationStatus = 'pending' | 'active' | 'rejected' | 'withdrawn';
export type AssociationSide = 'student' | 'institution';

/** How each relationship type reads on screen. */
export const RELATIONSHIP_LABELS: Record<RelationshipType, string> = {
  current_student: 'Current student',
  alumni: 'Alumni',
  research_scholar: 'Research scholar',
  faculty: 'Faculty',
  visiting_student: 'Visiting student',
  other: 'Other',
};

export const relationshipLabel = (type: string): string =>
  RELATIONSHIP_LABELS[type as RelationshipType] ?? 'Other';

export interface Association {
  id: string;
  relationshipType: RelationshipType;
  status: AssociationStatus;
  initiatedBy: AssociationSide;
  endedBy: AssociationSide | null;
  createdAt: string;
  updatedAt: string;
}

/** What the institution sees of a person: only what they agreed to share. */
export interface AssociatedPerson {
  userId: string;
  fullName: string;
  username: string;
  avatarUrl: string | null;
  /** The person's verified work-email tick (set by the server only). */
  verified?: boolean;
}

export interface DirectoryEntry extends Association {
  person: AssociatedPerson;
}

export interface DirectoryPage {
  counts: { active: number; pending: number };
  associations: DirectoryEntry[];
  nextCursor: string | null;
}

/** Someone who lists the institution in their education and can be invited. */
export interface Candidate extends AssociatedPerson {
  title: string | null;
  current: boolean;
  startYear: number | null;
  endYear: number | null;
  suggestedType: RelationshipType;
}

export interface CandidatesPage {
  people: Candidate[];
  nextCursor: string | null;
}

const PAGE_SIZE = '20';

/* ------------------------------------------------------------ institution */

export async function fetchDirectory(opts: {
  status: AssociationStatus;
  type?: RelationshipType | null;
  cursor?: string | null;
}): Promise<DirectoryPage> {
  const params = new URLSearchParams({ status: opts.status, limit: PAGE_SIZE });
  if (opts.type) params.set('type', opts.type);
  if (opts.cursor) params.set('cursor', opts.cursor);
  const { data } = await apiClient.get<DirectoryPage>(`/api/institution/associations?${params.toString()}`);
  return data;
}

export async function fetchCandidates(cursor?: string | null): Promise<CandidatesPage> {
  const params = new URLSearchParams({ limit: PAGE_SIZE });
  if (cursor) params.set('cursor', cursor);
  const { data } = await apiClient.get<CandidatesPage>(`/api/institution/associations/candidates?${params.toString()}`);
  return data;
}

type One = { association: Association };

export async function inviteToConfirm(userId: string, relationshipType: RelationshipType): Promise<Association> {
  const { data } = await apiClient.post<One>('/api/institution/associations/invite', { userId, relationshipType });
  return data.association;
}

const institutionAction = (action: 'approve' | 'reject' | 'remove') => async (id: string): Promise<Association> => {
  const { data } = await apiClient.post<One>(`/api/institution/associations/${encodeURIComponent(id)}/${action}`);
  return data.association;
};

export const approveAssociation = institutionAction('approve');
export const rejectAssociation = institutionAction('reject');
/** Cancels the institution's own pending invite, or removes an active association. */
export const removeAssociation = institutionAction('remove');

export async function changeRelationshipType(id: string, relationshipType: RelationshipType): Promise<Association> {
  const { data } = await apiClient.patch<One>(`/api/institution/associations/${encodeURIComponent(id)}`, {
    relationshipType,
  });
  return data.association;
}

/* -------------------------------------------------------- student directory */

/** The academic-year filter: 1st to 4th year (from the admission year), or alumni. */
export const DIRECTORY_YEARS = ['1', '2', '3', '4', 'alumni'] as const;
export type DirectoryYear = (typeof DIRECTORY_YEARS)[number];
export const DIRECTORY_YEAR_LABELS: Record<DirectoryYear, string> = {
  '1': '1st year',
  '2': '2nd year',
  '3': '3rd year',
  '4': '4th year',
  alumni: 'Alumni',
};

/** "1st year", "5th year", "Alumni", or null when not known. */
export function studyYearLabel(yearOfStudy: number | null, relationshipType: string): string | null {
  if (relationshipType === 'alumni') return 'Alumni';
  if (!yearOfStudy) return null;
  const tens = yearOfStudy % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[yearOfStudy % 10] ?? 'th';
  return `${yearOfStudy}${suffix} year`;
}

export interface NamedRef {
  id: string;
  name: string;
}

/** One Student Directory card: only what the person shares plus what the institution set. */
export interface StudentCard {
  id: string;
  relationshipType: RelationshipType;
  person: AssociatedPerson;
  department: NamedRef | null;
  course: NamedRef | null;
  admissionYear: number | null;
  yearOfStudy: number | null;
}

export interface StudentDirectoryPage {
  students: StudentCard[];
  nextCursor: string | null;
}

export interface StudentDirectoryFilters {
  department?: string | null;
  year?: DirectoryYear | null;
  q?: string | null;
}

export async function fetchStudentDirectory(
  filters: StudentDirectoryFilters,
  cursor?: string | null,
): Promise<StudentDirectoryPage> {
  const params = new URLSearchParams({ limit: PAGE_SIZE });
  if (filters.department) params.set('department', filters.department);
  if (filters.year) params.set('year', filters.year);
  const q = filters.q?.trim();
  if (q) params.set('q', q);
  if (cursor) params.set('cursor', cursor);
  const { data } = await apiClient.get<StudentDirectoryPage>(`/api/institution/associations/directory?${params.toString()}`);
  return data;
}

/** A field left out stays as it is; null clears it. */
export interface StudentDetailsInput {
  departmentId?: string | null;
  courseId?: string | null;
  admissionYear?: number | null;
}

export async function updateStudentDetails(
  id: string,
  input: StudentDetailsInput,
): Promise<Pick<StudentCard, 'department' | 'course' | 'admissionYear' | 'yearOfStudy'>> {
  const { data } = await apiClient.patch<{ association: StudentCard }>(
    `/api/institution/associations/${encodeURIComponent(id)}/details`,
    input,
  );
  const { department, course, admissionYear, yearOfStudy } = data.association;
  return { department, course, admissionYear, yearOfStudy };
}

/** The server's one-line reason for a refused change, when it sent one. */
export function associationError(error: unknown, fallback: string): string {
  const message = (error as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
  return typeof message === 'string' && message.length < 200 ? message : fallback;
}

/* ----------------------------------------------------------------- person */

export interface InstitutionRef {
  id: string;
  slug: string | null;
  name: string;
  logoUrl: string | null;
  city?: string | null;
}

export interface MyAssociation extends Association {
  institution: InstitutionRef;
}

export interface MyAssociationsPage {
  associations: MyAssociation[];
  nextCursor: string | null;
}

/** Where the signed-in person stands with one institution. */
export interface StatusWith {
  institution: InstitutionRef;
  association: Association | null;
  /** False when the person is under 18 or has no date of birth on file. */
  eligible: boolean;
}

export async function fetchMyAssociations(cursor?: string | null): Promise<MyAssociationsPage> {
  const params = new URLSearchParams({ limit: PAGE_SIZE });
  if (cursor) params.set('cursor', cursor);
  const { data } = await apiClient.get<MyAssociationsPage>(`/api/associations?${params.toString()}`);
  return data;
}

export async function fetchStatusWith(slug: string): Promise<StatusWith> {
  const { data } = await apiClient.get<StatusWith>(`/api/associations/institution/${encodeURIComponent(slug)}`);
  return data;
}

export async function requestToJoin(slug: string, relationshipType: RelationshipType): Promise<Association> {
  const { data } = await apiClient.post<One>('/api/associations', { institution: slug, relationshipType });
  return data.association;
}

const personAction = (action: 'accept' | 'decline' | 'withdraw') => async (id: string): Promise<Association> => {
  const { data } = await apiClient.post<One>(`/api/associations/${encodeURIComponent(id)}/${action}`);
  return data.association;
};

export const acceptInvite = personAction('accept');
export const declineInvite = personAction('decline');
/** Cancels the person's own pending request, or leaves an active association. */
export const withdrawAssociation = personAction('withdraw');
