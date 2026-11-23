/** Messages, caps and the status set for applications. */

export const APPLICATIONS_MESSAGES = {
  NOT_FOUND: 'That post is not available.',
  NOT_ENTITY_POST: 'Applications go to posts published by an organisation or institution.',
  ALREADY_APPLIED: 'You have already applied to this post.',
  CLOSED: 'Applications are closed for this post.',
  NO_RESUME: 'Upload a resume on your profile before applying.',
  WITH_DECISION: 'This application already has a decision. It can no longer be withdrawn.',
  WITHDRAWN: 'This application was already withdrawn.',
  RESUME_GONE: 'The applicant removed their resume; there is nothing to view.',
  NOTE_TOO_LONG: 'Keep the note under 2,000 characters.',
} as const;

export const APPLICATION_STATUSES = [
  'submitted',
  'shortlisted',
  'rejected',
  'withdrawn',
] as const;

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

/** Changeable statuses an admin may set. `withdrawn` is the applicant's alone. */
export const ADMIN_SETTABLE: readonly ApplicationStatus[] = ['shortlisted', 'rejected'];

/** How many rows one list endpoint returns, newest first. */
export const LIST_MAX = 50;
