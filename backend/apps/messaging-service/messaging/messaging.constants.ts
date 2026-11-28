/**
 * Messaging limits and wording (docs/features/direct-messaging-spec.md).
 * Every list is bounded here; the service clamps to these.
 */

export const MESSAGE_MAX = 2000;
/** The short ask of a structured request (S1). */
export const REQUEST_ASK_MAX = 300;
export const REPORT_NOTE_MAX = 500;

export const INBOX_LIMIT_DEFAULT = 20;
export const INBOX_LIMIT_MAX = 30;
export const THREAD_LIMIT_DEFAULT = 30;
export const THREAD_LIMIT_MAX = 50;
/** A report copies at most this many recent messages into its snapshot. */
export const REPORT_SNAPSHOT_MAX = 20;

/** An unanswered request closes itself after this long (S1). */
export const REQUEST_EXPIRY_DAYS = 14;
/** How often the expiry sweep runs in the worker role. */
export const REQUEST_EXPIRY_SWEEP_MS = 60 * 60 * 1000;
/** Rows the sweep closes per pass (bounded batch). */
export const REQUEST_EXPIRY_BATCH = 500;

/** Purposes of a first message to someone you are not connected with (S1). */
export const PURPOSES = [
  'project_review',
  'technical_guidance',
  'internship_enquiry',
  'collaboration',
  'investment_pitch',
] as const;
export type Purpose = (typeof PURPOSES)[number];

/** Polite, pre-written declines: the sender always gets an answer (Promise 1). */
export const DECLINE_REASONS = ['not_now', 'not_a_fit', 'point_elsewhere'] as const;
export type DeclineReason = (typeof DECLINE_REASONS)[number];

export const DECLINE_TEXT: Record<DeclineReason, string> = {
  not_now: 'Thanks for reaching out. I can’t take this on right now, but I wish you the best with it.',
  not_a_fit: 'Thanks for reaching out. I don’t think I’m the right person for this one, but good luck.',
  point_elsewhere: 'Thanks for reaching out. Someone else would be better placed to help with this. Good luck.',
};

export const EXPIRED_TEXT = 'No reply this time. This request closed after 14 days, so you can move on.';
export const ACCEPTED_TEXT = 'Request accepted. You can now message each other.';

export const REPORT_REASONS = ['spam', 'harassment', 'scam', 'child_safety', 'ip_theft', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const DM_POLICIES = ['connections', 'verified'] as const;
export type DmPolicy = (typeof DM_POLICIES)[number];

/** Who may start a new direct message with you. */
export const SENDER_SCOPES = ['connections', 'ecosystem'] as const;
export type SenderScope = (typeof SENDER_SCOPES)[number];

/** Auto-archive choices: 0 is off. */
export const AUTO_ARCHIVE_DAYS = [0, 30, 60, 90] as const;

/** Presence is a Redis key with this TTL, refreshed by the messages page while open. */
export const PRESENCE_TTL_SECONDS = 90;

/** A sender may edit their own message for this long after it was sent. */
export const MESSAGE_EDIT_WINDOW_MS = 60 * 1000;
/** Text left behind when a message is unsent for everyone. */
export const DELETED_MESSAGE_BODY = 'This message was deleted.';

/** Socket events (sent on the user's existing notifications room). */
export const CHAT_EVENTS = {
  MESSAGE: 'chat:message',
  READ: 'chat:read',
  CONVERSATION: 'chat:conversation',
  REVOKED: 'chat:revoked',
  UNREAD: 'chat:unread',
  TYPING: 'chat:typing',
  EDITED: 'chat:edited',
  DELETED: 'chat:deleted',
} as const;

/** The one answer for every refusal, so a block or a setting is never revealed. */
export const CANNOT_MESSAGE = 'You can’t message this person.';
