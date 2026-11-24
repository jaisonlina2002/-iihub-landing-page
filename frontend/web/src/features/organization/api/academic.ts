/**
 * The institution's academic lists (departments and courses & programmes),
 * read and written through the one session the organisation workspace runs
 * on. Organisations get 403 from the server, and the pages show a locked
 * card instead of a form.
 */

import { API_BASE_URL } from '../../../shared/api-client/client';
import { safeServerText, statusMessage } from '@shared/api/user-message';

export interface DepartmentRecord {
  id: string;
  code: string;
  name: string;
}

export type CourseType = 'degree' | 'diploma' | 'certificate' | 'doctoral' | 'fellowship';

export type CourseDuration = '6 months' | '1 year' | '2 years' | '3 years' | '4 years' | '5 years';

/** Courses Offered groups: UG, PG, Doctorate (null = not set yet). */
export type CourseLevel = 'ug' | 'pg' | 'doctorate';

export interface CourseRecord {
  id: string;
  name: string;
  type: CourseType;
  duration: CourseDuration;
  level?: CourseLevel | null;
  departmentId: string | null;
}

/** Patent figures as the institution reports them (not verified by I2HUB). */
export interface PatentStats {
  filed: number;
  published: number;
  granted: number;
  updatedAt: string | null;
}

export interface AcademicLists {
  departments: DepartmentRecord[];
  courses: CourseRecord[];
  /** Absent on an older server; read as zeros. */
  patents?: PatentStats;
}

export interface DepartmentInput {
  code: string;
  name: string;
}

export interface CourseInput {
  name: string;
  type: CourseType;
  duration: CourseDuration;
  level: CourseLevel | null;
  departmentId: string | null;
}

export const COURSE_LEVELS: readonly CourseLevel[] = ['ug', 'pg', 'doctorate'];
export const COURSE_LEVEL_LABELS: Record<CourseLevel, string> = {
  ug: 'UG',
  pg: 'PG',
  doctorate: 'Doctorate',
};
/** Long names, for headings and screen readers. */
export const COURSE_LEVEL_NAMES: Record<CourseLevel, string> = {
  ug: 'Undergraduate',
  pg: 'Postgraduate',
  doctorate: 'Doctorate',
};

/** A department's (or the institution's) courses, grouped UG / PG / Doctorate, then "not set". */
export function groupByLevel(courses: readonly CourseRecord[]): { level: CourseLevel | null; courses: CourseRecord[] }[] {
  const groups: { level: CourseLevel | null; courses: CourseRecord[] }[] = [
    ...COURSE_LEVELS.map((level) => ({ level: level as CourseLevel | null, courses: [] as CourseRecord[] })),
    { level: null, courses: [] },
  ];
  const seen = new Set<string>();
  for (const course of courses) {
    if (seen.has(course.id)) continue;
    seen.add(course.id);
    const level = course.level && COURSE_LEVELS.includes(course.level) ? course.level : null;
    groups.find((g) => g.level === level)!.courses.push(course);
  }
  return groups;
}

/** The id the "Institution-wide" group goes by in a URL (courses with no department). */
export const GENERAL_DEPARTMENT = 'general';

/** The courses of one department, or of none (GENERAL_DEPARTMENT). */
export function coursesOf(lists: AcademicLists, departmentId: string): CourseRecord[] {
  const target = departmentId === GENERAL_DEPARTMENT ? null : departmentId;
  return lists.courses.filter((c) => (c.departmentId ?? null) === target);
}

export const NO_PATENTS: PatentStats = { filed: 0, published: 0, granted: 0, updatedAt: null };

export class AcademicError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = 'AcademicError';
    this.status = status;
  }
}

/** Never echo the server's 401/403 body; say what the screen means. */
const FALLBACKS: Record<number, string> = {
  401: 'Please sign in to your organisation account.',
  403: 'This page is for institution admins.',
  404: 'That was not found.',
};

const COURSE_TYPES = ['degree', 'diploma', 'certificate', 'doctoral', 'fellowship'] as const;
export const COURSE_TYPE_LABELS: Record<CourseType, string> = {
  degree: 'Degree',
  diploma: 'Diploma',
  certificate: 'Certificate',
  doctoral: 'Doctoral',
  fellowship: 'Fellowship',
};
export const COURSE_TYPE_OPTIONS = COURSE_TYPES.map((value) => ({ value, label: COURSE_TYPE_LABELS[value] }));

const COURSE_DURATIONS = ['6 months', '1 year', '2 years', '3 years', '4 years', '5 years'] as const;
export const COURSE_DURATION_OPTIONS = COURSE_DURATIONS.map((value) => ({ value }));

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'content-type': 'application/json', ...(init.headers ?? {}) },
  });
  if (response.status === 204) return undefined as T;
  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    // Some answers have no body; the status code is the answer.
  }
  if (!response.ok) {
    // Status wording first, then the server's own sentence only when it reads
    // like one for people ("That department code is already used"). A stack
    // trace or a validation code name never reaches the screen.
    const raw = (data as { message?: unknown } | null)?.message;
    throw new AcademicError(
      FALLBACKS[response.status] ??
        safeServerText(response.status, raw) ??
        statusMessage(response.status),
      response.status,
    );
  }
  return data as T;
}

/** Both lists, one round trip, for the workspace screens. */
export function listAcademic(): Promise<AcademicLists> {
  return call<AcademicLists>('/api/institution/academic');
}

export function createDepartment(input: DepartmentInput): Promise<DepartmentRecord> {
  return call<DepartmentRecord>('/api/institution/academic/departments', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateDepartment(id: string, input: Partial<DepartmentInput>): Promise<DepartmentRecord> {
  return call<DepartmentRecord>(`/api/institution/academic/departments/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function deleteDepartment(id: string): Promise<void> {
  return call<void>(`/api/institution/academic/departments/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function createCourse(input: CourseInput): Promise<CourseRecord> {
  return call<CourseRecord>('/api/institution/academic/courses', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateCourse(id: string, input: Partial<CourseInput>): Promise<CourseRecord> {
  return call<CourseRecord>(`/api/institution/academic/courses/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function deleteCourse(id: string): Promise<void> {
  return call<void>(`/api/institution/academic/courses/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

/** Saves the three patent figures (whole numbers, 0 or more). */
export function updatePatents(input: { filed: number; published: number; granted: number }): Promise<PatentStats> {
  return call<PatentStats>('/api/institution/academic/patents', {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}
