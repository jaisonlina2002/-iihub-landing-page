export const NotificationType = {
  CONNECTION_REQUEST: 'connection_request',
  CONNECTION_ACCEPTED: 'connection_accepted',
  CONNECTION_DECLINED: 'connection_declined',
  POST_LIKED: 'post_liked',
  COMMENT: 'comment',
  COMMENT_REPLY: 'comment_reply',
  MENTION: 'mention',
  POST_PUBLISHED: 'post_published',
  APPLICATION_REQUEST: 'application_request',
  DOCUMENT_ACCESS_REQUEST: 'document_access_request',
  DOCUMENT_ACCESS_DECIDED: 'document_access_decided',
  APPLICATION_ACCEPTED: 'application_accepted',
  APPLICATION_REJECTED: 'application_rejected',
  VERIFICATION_APPROVED: 'verification_approved',
  VERIFICATION_REJECTED: 'verification_rejected',
  NDA_REQUEST: 'nda_request',
  NDA_DECIDED: 'nda_decided',
  MENTOR_INVITE: 'mentor_invite',
  MENTOR_INVITE_ACCEPTED: 'mentor_invite_accepted',
  GROUP_INVITE: 'group_invite',
  COLLEGE_ANNOUNCEMENT: 'college_announcement',
  // Institution associations: a request or invite to answer, and its outcome.
  ASSOCIATION_REQUEST: 'association_request',
  ASSOCIATION_INVITE: 'association_invite',
  ASSOCIATION_ACCEPTED: 'association_accepted',
  ASSOCIATION_DECLINED: 'association_declined',
  ASSOCIATION_REMOVED: 'association_removed',
  ASSOCIATION_UPDATED: 'association_updated',
  HACKATHON_REMINDER: 'hackathon_reminder',
  WALLET_CHANGE: 'wallet_change',
  SYSTEM_ANNOUNCEMENT: 'system_announcement',
  CUSTOM_MATCH: 'custom_match',
  SECURITY_ALERT: 'security_alert',
} as const;

export type NotificationType =
  (typeof NotificationType)[keyof typeof NotificationType];
/**
 * Account & Security: the only notifications nobody can switch off. They always reach the
 * notification centre AND are always emailed, whatever the person has chosen. This is the
 * one list that decides it (the settings screen only shows it, locked).
 *   - the result of verifying an account or an organisation
 *   - a security alert (for example, the password was changed)
 * Everything else, including application decisions, follows the person's own settings.
 */
export const CRITICAL_TYPES: ReadonlySet<string> = new Set([
  NotificationType.VERIFICATION_APPROVED,
  NotificationType.VERIFICATION_REJECTED,
  NotificationType.SECURITY_ALERT,
]);

/** The switch that controls each kind of bell notification; types not listed here are always delivered while the bell is on. */
export const PREFERENCE_FOR_TYPE = {
  [NotificationType.POST_LIKED]: 'inAppLikes',
  [NotificationType.COMMENT]: 'inAppComments',
  [NotificationType.COMMENT_REPLY]: 'inAppComments',
  [NotificationType.MENTION]: 'inAppComments',
  [NotificationType.CONNECTION_REQUEST]: 'inAppConnections',
  [NotificationType.CONNECTION_ACCEPTED]: 'inAppConnections',
  [NotificationType.CONNECTION_DECLINED]: 'inAppConnections',
  [NotificationType.POST_PUBLISHED]: 'inAppFollowing',
  // An institution telling its confirmed students about a post: the same
  // switch as updates from pages the person follows.
  [NotificationType.COLLEGE_ANNOUNCEMENT]: 'inAppFollowing',
  [NotificationType.APPLICATION_REQUEST]: 'inAppAlerts',
  [NotificationType.ASSOCIATION_REQUEST]: 'inAppAlerts',
  [NotificationType.ASSOCIATION_INVITE]: 'inAppAlerts',
  [NotificationType.ASSOCIATION_ACCEPTED]: 'inAppAlerts',
  [NotificationType.ASSOCIATION_DECLINED]: 'inAppAlerts',
  [NotificationType.ASSOCIATION_REMOVED]: 'inAppAlerts',
  [NotificationType.ASSOCIATION_UPDATED]: 'inAppAlerts',
  [NotificationType.DOCUMENT_ACCESS_REQUEST]: 'inAppAlerts',
  [NotificationType.DOCUMENT_ACCESS_DECIDED]: 'inAppAlerts',
  [NotificationType.NDA_REQUEST]: 'inAppAlerts',
  [NotificationType.NDA_DECIDED]: 'inAppAlerts',
  [NotificationType.WALLET_CHANGE]: 'inAppWallet',
  [NotificationType.CUSTOM_MATCH]: 'inAppAlerts',
} as const;

export type PreferenceKey = (typeof PREFERENCE_FOR_TYPE)[keyof typeof PREFERENCE_FOR_TYPE];

/** Where the email for a critical event sends the person (a path on the web app). */
export const CRITICAL_PATH: Record<string, string> = {
  [NotificationType.VERIFICATION_APPROVED]: '/settings/security',
  [NotificationType.VERIFICATION_REJECTED]: '/settings/security',
  [NotificationType.SECURITY_ALERT]: '/settings/security',
};

/** A wallet notification is either credits added or credits spent; each has its own email switch. */
export type WalletKind = 'topup' | 'spend';

/**
 * What a new-login email needs, carried in the notification's data.
 *
 * The device is named by browser and operating-system family (never a
 * version), and the place is the city of the SHORTENED network - the server
 * never knows more than that, and neither does the email.
 *
 * A type and not an interface, so it can sit inside the JSON payload as it is.
 */
export type NewLoginData = {
  /** The device, named by browser and operating-system family. */
  device: string;
  /** The place, in words ("Madurai, Tamil Nadu, India"), or null when unknown. */
  location: string | null;
  /** When the sign-in happened. ISO, because the payload is stored as JSON. */
  at: string;
};
