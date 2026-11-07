export const NotificationType = {
  CONNECTION_REQUEST: 'connection_request',
  CONNECTION_ACCEPTED: 'connection_accepted',
  CONNECTION_DECLINED: 'connection_declined',
  POST_LIKED: 'post_liked',
  COMMENT: 'comment',
  MENTION: 'mention',
  POST_PUBLISHED: 'post_published',
  APPLICATION_ACCEPTED: 'application_accepted',
  APPLICATION_REJECTED: 'application_rejected',
  VERIFICATION_APPROVED: 'verification_approved',
  VERIFICATION_REJECTED: 'verification_rejected',
  NDA_REQUEST: 'nda_request',
  MENTOR_INVITE: 'mentor_invite',
  MENTOR_INVITE_ACCEPTED: 'mentor_invite_accepted',
  GROUP_INVITE: 'group_invite',
  COLLEGE_ANNOUNCEMENT: 'college_announcement',
  HACKATHON_REMINDER: 'hackathon_reminder',
  WALLET_CHANGE: 'wallet_change',
  SYSTEM_ANNOUNCEMENT: 'system_announcement',
  CUSTOM_MATCH: 'custom_match',
} as const;

export type NotificationType =
  (typeof NotificationType)[keyof typeof NotificationType];
/**
 * Always delivered, whatever the person has switched off: a decision about
 * their application or their verification. (Baseline: "critical, immediate".)
 */
export const CRITICAL_TYPES: ReadonlySet<string> = new Set([
  NotificationType.APPLICATION_ACCEPTED,
  NotificationType.APPLICATION_REJECTED,
  NotificationType.VERIFICATION_APPROVED,
  NotificationType.VERIFICATION_REJECTED,
]);

/** The switch that controls each kind of bell notification; types not listed here are always delivered while the bell is on. */
export const PREFERENCE_FOR_TYPE = {
  [NotificationType.POST_LIKED]: 'inAppLikes',
  [NotificationType.COMMENT]: 'inAppComments',
  [NotificationType.MENTION]: 'inAppComments',
  [NotificationType.CONNECTION_REQUEST]: 'inAppConnections',
  [NotificationType.CONNECTION_ACCEPTED]: 'inAppConnections',
  [NotificationType.CONNECTION_DECLINED]: 'inAppConnections',
  [NotificationType.POST_PUBLISHED]: 'inAppFollowing',
  [NotificationType.WALLET_CHANGE]: 'inAppWallet',
} as const;

export type PreferenceKey = (typeof PREFERENCE_FOR_TYPE)[keyof typeof PREFERENCE_FOR_TYPE];
