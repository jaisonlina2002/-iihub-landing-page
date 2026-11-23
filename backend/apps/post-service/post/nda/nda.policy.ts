/**
 * NDA gating (project plan objective #5). The one place that says how a
 * signed NDA moves and who may sign one. Change the rule here, not at call
 * sites. The "is this post gated at all?" rule lives in post-visibility.ts
 * with the rest of feed visibility.
 *
 *   pending   the reader signed; the post's owner has not decided yet
 *   approved  the owner approved: the reader sees the body and the files
 *   revoked   the owner withdrew access (or declined a pending signing);
 *             the reader may sign again, which returns the row to pending
 */

export const NDA_STATUSES = ['pending', 'approved', 'revoked'] as const;
export type NdaStatus = (typeof NDA_STATUSES)[number];

/** Owner-inbox page size (same class as the document-access inbox). */
export const NDA_INBOX_LIMIT_DEFAULT = 20;
export const NDA_INBOX_LIMIT_MAX = 50;

/** A request notifies at most this many admins of an organisation/institution page. */
export const NDA_OWNER_NOTIFY_MAX = 5;

/**
 * Whether a live NDA row unlocks a gated post's body and files. Only an
 * approved row does: revoking takes effect on the next read, like the
 * document-access grant.
 */
export function ndaUnlocks(status: string | null | undefined): boolean {
  return status === 'approved';
}

/** Who may sign: any email-verified, active platform user (same bar as asking for a file). */
export function maySignNda(user: {
  emailVerified: boolean;
  accountState: string;
  deletedAt: Date | null;
}): boolean {
  return user.emailVerified && user.accountState === 'active' && user.deletedAt === null;
}

/** The signature line: a typed full name, trimmed, bounded by the column. */
export function normalizeSignature(raw: string): string {
  return raw.trim().slice(0, 200);
}

/** Which statuses each owner decision may move an agreement from. */
export const NDA_DECISION_FROM: Record<'approve' | 'revoke', NdaStatus[]> = {
  approve: ['pending'],
  revoke: ['pending', 'approved'],
};
export const NDA_DECISION_TO: Record<'approve' | 'revoke', NdaStatus> = {
  approve: 'approved',
  revoke: 'revoked',
};

export const NDA_ERRORS = {
  NOT_GATED: 'This post is not behind an NDA.',
  OWN_POST: 'You manage this post, so its files are already visible to you.',
  EMAIL_UNVERIFIED: 'Verify your email address before signing an NDA.',
  SIGNATURE_REQUIRED: 'Type your full name on the signature line.',
  AGREEMENT_NOT_FOUND: 'NDA request not found.',
  ALREADY_DECIDED: 'This NDA request has already been decided.',
  NDA_REQUIRED: "This project's description and files are behind an NDA. Sign it and wait for the owner's approval.",
} as const;
