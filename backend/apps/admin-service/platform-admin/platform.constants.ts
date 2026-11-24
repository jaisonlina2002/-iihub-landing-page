import type { AdminActionKind } from '../../../libs/audit/audit.service';

export const ORG_REVIEW_STATUSES = [
  'pending_approval',
  'approved',
  'rejected',
  'suspended',
] as const;
export type OrgReviewStatus = (typeof ORG_REVIEW_STATUSES)[number];

export const ORG_KINDS = ['organization', 'institution'] as const;
export type OrgKindParam = (typeof ORG_KINDS)[number];

export const DECISION_ACTIONS = [
  'approve',
  'reject',
  'suspend',
  'reinstate',
] as const;
export type DecisionAction = (typeof DECISION_ACTIONS)[number];

/**
 * The status machine for an organisation or institute. A rejected one can be
 * approved after a second look; a suspended one only comes back through
 * "reinstate". reject and suspend must say why.
 */
export const TRANSITIONS: Record<
  DecisionAction,
  {
    from: readonly OrgReviewStatus[];
    to: OrgReviewStatus;
    audit: AdminActionKind;
    needsReason: boolean;
  }
> = {
  approve: {
    from: ['pending_approval', 'rejected'],
    to: 'approved',
    audit: 'approve',
    needsReason: false,
  },
  reject: {
    from: ['pending_approval'],
    to: 'rejected',
    audit: 'reject',
    needsReason: true,
  },
  suspend: {
    from: ['approved'],
    to: 'suspended',
    audit: 'suspend',
    needsReason: true,
  },
  reinstate: {
    from: ['suspended'],
    to: 'approved',
    audit: 'approve',
    needsReason: false,
  },
};

/** Matches the default access-token lifetime (JWT_EXPIRES_IN=30m). */
export const PLATFORM_COOKIE_MAX_AGE_SECONDS = 30 * 60;

export const PLATFORM_MESSAGES = {
  INVALID_LOGIN: 'Invalid email or password',
  NOT_FOUND: 'Organisation not found',
  REASON_REQUIRED: 'Say why: a reason is required for this action.',
  BAD_TRANSITION: (action: string, status: string) =>
    `Cannot ${action} something that is ${status.replace('_', ' ')}.`,
} as const;
