/**
 * Document access control (Update 2). The one place that says who may read an
 * attachment directly and how long a download token lives. Change the rule
 * here, not at call sites.
 *
 *   open        any reader who can see the post (today's behaviour)
 *   on_request  the post's managers directly; anyone else only with an
 *               approved request, through a signed token, and a PDF is
 *               watermarked with who downloaded it
 */
export const ATTACHMENT_ACCESS = ['open', 'on_request'] as const;
export type AttachmentAccess = (typeof ATTACHMENT_ACCESS)[number];

export const REQUEST_STATUSES = ['pending', 'approved', 'rejected', 'revoked'] as const;
export type AccessRequestStatus = (typeof REQUEST_STATUSES)[number];

/** Confirmed decision: a signed download token is good for 30 minutes. */
export const DOWNLOAD_TOKEN_TTL_SECONDS = 30 * 60;

/** After a decline or a withdrawal, the same person may ask again after a day. */
export const REREQUEST_COOLDOWN_MS = 24 * 60 * 60 * 1000;

/** Owner inbox page size. */
export const INBOX_LIMIT_DEFAULT = 20;
export const INBOX_LIMIT_MAX = 50;

/** A request notifies at most this many admins of an organisation/institution page. */
export const OWNER_NOTIFY_MAX = 5;

/**
 * The single direct-download rule. A manager always reads their own file; an
 * 'on_request' file is otherwise reachable only through a download token.
 */
export function mayDownloadDirectly(access: string, isManager: boolean): boolean {
  return access !== 'on_request' || isManager;
}

/**
 * Whether a requester may download through a token: the request must be
 * approved now (not merely when the token was minted), so revoking takes
 * effect on the next download.
 */
export function grantIsLive(status: string | null | undefined): boolean {
  return status === 'approved';
}

/** Who may request: any email-verified, active platform user (confirmed decision). */
export function mayRequestAccess(user: {
  emailVerified: boolean;
  accountState: string;
  deletedAt: Date | null;
}): boolean {
  return user.emailVerified && user.accountState === 'active' && user.deletedAt === null;
}

export const DOCUMENT_ACCESS_ERRORS = {
  REQUEST_REQUIRED: 'The owner shares this file on request. Ask for access to download it.',
  NOT_ON_REQUEST: 'This file is open to every reader; download it directly.',
  OWN_FILE: 'You manage this post, so you can download the file directly.',
  EMAIL_UNVERIFIED: 'Verify your email address before asking for files.',
  NOT_ALLOWED: 'You cannot ask for this file.',
  NOT_APPROVED: 'The owner has not approved your request for this file.',
  TOKEN_INVALID: 'This download link is not valid or has expired. Open the file again from the post.',
  REQUEST_NOT_FOUND: 'Request not found.',
  ALREADY_DECIDED: 'This request has already been decided.',
  COOLDOWN: 'You can ask for this file again 24 hours after the last decision.',
  WATERMARK_FAILED:
    'This PDF could not be prepared for download (it may be encrypted or damaged). Ask the owner to upload it again.',
} as const;
