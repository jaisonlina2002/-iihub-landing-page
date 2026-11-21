/**
 * The institution's academic lists (departments and courses & programmes),
 * read and written through the one session the organisation workspace runs
 * on. Organisations get 403 from the server, and the pages show a locked
 * card instead of a form.
 */

import { API_BASE_URL } from '../../../shared/api-client/client';
import { safeServerText, statusMessage } from '../../../shared/api-client/user-message';

export interface DepartmentRecord {
  id: string;
  code: string;
  name: string;
}

export type CourseType = 'degree' | 'diploma' | 'certificate' | 'doctoral' | 'fellowship';

export type CourseDuration = '6 months' | '1 year' | '2 years' | '3 years' | '4 years' | '5 years';

export interface CourseRecord {
  id: string;
  name: string;
  type: CourseType;
  duration: CourseDuration;
  departmentId: string | null;
}

export interface AcademicLists {
  departments: DepartmentRecord[];
  courses: CourseRecord[];
}

export interface DepartmentInput {
  code: string;
  name: string;
}

export interface CourseInput {
  name: string;
  type: CourseType;
  duration: CourseDuration;
  departmentId: string | null;
}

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
