/** Message bodies, caps and the allowed value sets for the academic lists. */

export const ACADEMIC_MESSAGES = {
  DEPARTMENT_LIMIT: 'This institution already has the maximum of 50 departments.',
  COURSE_LIMIT: 'This institution already has the maximum of 200 courses.',
  DEPARTMENT_NOT_MINE: 'That department does not belong to this institution.',
  DUPLICATE_CODE: 'A department with that code already exists.',
  NOT_FOUND: 'Not found.',
} as const;

/** Course types the product offers on the form. The database CHECK matches. */
export const COURSE_TYPES = ['degree', 'diploma', 'certificate', 'doctoral', 'fellowship'] as const;
export type CourseType = (typeof COURSE_TYPES)[number];

/** Durations the product offers on the form. The database CHECK matches. */
export const COURSE_DURATIONS = ['6 months', '1 year', '2 years', '3 years', '4 years', '5 years'] as const;
export type CourseDuration = (typeof COURSE_DURATIONS)[number];

/** Course levels for "Courses offered" (UG / PG / Doctorate). The database CHECK matches. */
export const COURSE_LEVELS = ['ug', 'pg', 'doctorate'] as const;
export type CourseLevel = (typeof COURSE_LEVELS)[number];

/** Patent figures are whole numbers from 0 up to this (a sanity cap, not a product limit). */
export const PATENT_MAX = 1_000_000;

/** Bounded lists (100k-scale rule): the API refuses beyond these. */
export const MAX_DEPARTMENTS = 50;
export const MAX_COURSES = 200;
