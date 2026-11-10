/** Messages, caps and the type set for notifications. */

export const NOTIFICATION_TYPES = [
  'like',
  'reshare',
  'comment',
  'org_approved',
  'org_rejected',
  'org_suspended',
  'org_reinstated',
  'application_shortlisted',
  'application_rejected',
] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/** Human-readable fragment: "<actor> <this> your post" etc. */
export const NOTIFICATION_VERBS: Record<NotificationType, string> = {
  like: 'liked your post',
  reshare: 'reshared your post',
  comment: 'commented on your post',
  org_approved: 'approved your organisation',
  org_rejected: 'rejected your organisation',
  org_suspended: 'suspended your organisation',
  org_reinstated: 'reinstated your organisation',
  application_shortlisted: 'shortlisted your application',
  application_rejected: 'rejected your application',
};

/** What the notification links to, when tapped. */
export const NOTIFICATION_LINK: Record<NotificationType, 'post' | 'application'> = {
  like: 'post',
  reshare: 'post',
  comment: 'post',
  org_approved: 'post',
  org_rejected: 'post',
  org_suspended: 'post',
  org_reinstated: 'post',
  application_shortlisted: 'application',
  application_rejected: 'application',
};

/** How many rows one list endpoint returns, newest first. */
export const LIST_MAX = 50;
