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