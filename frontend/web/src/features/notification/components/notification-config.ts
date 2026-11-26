import {
  AtSign,
  Bell,
  Briefcase,
  CheckCircle2,
  FileText,
  Lock,
  Megaphone,
  MessageCircle,
  MessageSquare,
  ShieldCheck,
  Trophy,
  UserPlus,
  UserCheck,
  UserX,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

import type { NotificationItem } from '@/features/notification/api/notifications';

export interface NotificationPresentation {
  label: string;
  Icon: LucideIcon;
  href: string;
}

const baseHref = (notification: NotificationItem) => {
  switch (notification.entityType) {
    case 'post':
      return notification.entityId ? `/post/${notification.entityId}` : '/feed';
    case 'user':
      return notification.actor?.username ? `/profile/${encodeURIComponent(notification.actor.username)}` : '/network';
    default:
      return '/feed';
  }
};

export const NOTIFICATION_CONFIG: Record<
  string,
  (notification: NotificationItem) => NotificationPresentation
> = {
  connection_request: () => ({
    label: 'Connection request',
    Icon: UserPlus,
    href: '/network',
  }),
  connection_accepted: (notification) => ({
    label: 'Connection accepted',
    Icon: UserCheck,
    href: baseHref(notification),
  }),
  connection_declined: (notification) => ({
    label: 'Connection declined',
    Icon: UserX,
    href: baseHref(notification),
  }),
  post_liked: (notification) => ({
    label: 'Post liked',
    Icon: FileText,
    href: baseHref(notification),
  }),
  comment: (notification) => ({
    label: 'New review',
    Icon: MessageCircle,
    href: `${baseHref(notification)}#comment`,
  }),
  comment_reply: (notification) => ({
    label: 'Reply to your review',
    Icon: MessageCircle,
    href: `${baseHref(notification)}#comment`,
  }),
  mention: (notification) => ({
    label: 'You were mentioned',
    Icon: AtSign,
    href: `${baseHref(notification)}#comment`,
  }),
  document_access_request: () => ({
    label: 'File request',
    Icon: Lock,
    href: '/document-requests',
  }),
  document_access_decided: (notification) => ({
    label: 'File request update',
    Icon: Lock,
    href: baseHref(notification),
  }),
  post_published: (notification) => ({
    label: 'New post',
    Icon: FileText,
    href: baseHref(notification),
  }),
  // The post's author ("Asha is interested in applying") opens the applicant's
  // profile; the applicant's own receipt ("Application request sent") has no
  // actor and keeps opening the post.
  application_request: (notification) => ({
    label: 'Application',
    Icon: Briefcase,
    href: notification.actor?.username
      ? `/profile/${encodeURIComponent(notification.actor.username)}`
      : baseHref(notification),
  }),
  application_accepted: () => ({
    label: 'Application accepted',
    Icon: CheckCircle2,
    href: '/applications',
  }),
  application_rejected: () => ({
    label: 'Application rejected',
    Icon: UserX,
    href: '/applications',
  }),
  verification_approved: () => ({
    label: 'Verification approved',
    Icon: ShieldCheck,
    href: '/settings',
  }),
  verification_rejected: () => ({
    label: 'Verification rejected',
    Icon: ShieldCheck,
    href: '/settings',
  }),
  nda_request: (notification) => ({
    label: 'NDA request',
    Icon: Lock,
    href: baseHref(notification),
  }),
  nda_decided: (notification) => ({
    label: 'NDA decision',
    Icon: Lock,
    href: baseHref(notification),
  }),
  mentor_invite: (notification) => ({
    label: 'Mentor invite',
    Icon: Users,
    href: baseHref(notification),
  }),
  mentor_invite_accepted: (notification) => ({
    label: 'Mentor invite accepted',
    Icon: Users,
    href: baseHref(notification),
  }),
  group_invite: (notification) => ({
    label: 'Group project invite',
    Icon: Users,
    href: baseHref(notification),
  }),
  // An institution telling its confirmed students about a post: opens that post.
  college_announcement: (notification) => ({
    label: 'Announcement',
    Icon: Megaphone,
    href: baseHref(notification),
  }),
  hackathon_reminder: (notification) => ({
    label: 'Hackathon reminder',
    Icon: Trophy,
    href: notification.entityId ? `/events/${notification.entityId}` : '/feed',
  }),
  wallet_change: () => ({
    label: 'Wallet update',
    Icon: Wallet,
    href: '/wallet',
  }),
  system_announcement: () => ({
    label: 'System announcement',
    Icon: Bell,
    href: '/notifications',
  }),
  custom_match: (notification) => ({
    label: 'New match',
    Icon: Briefcase,
    href: baseHref(notification),
  }),
};

export function notificationPresentation(
  notification: NotificationItem,
): NotificationPresentation {
  const presentation = NOTIFICATION_CONFIG[notification.type];
  if (presentation) return presentation(notification);

  return {
    label: notification.title,
    Icon: MessageSquare,
    href: baseHref(notification),
  };
}

export interface NotificationHeadline {
  /** Shown in bold before the text; null for events with no person behind them. */
  actorName: string | null;
  text: string;
  /** Show the preview in quotation marks (it is what the person wrote). */
  quote: boolean;
}

/** What the person did, in the words social apps use: "Asha commented on your post". */
const ACTIONS: Record<string, { text: string; quote?: boolean }> = {
  comment: { text: 'reviewed your post', quote: true },
  mention: { text: 'mentioned you in a review', quote: true },
  comment_reply: { text: 'replied to a review', quote: true },
  document_access_request: { text: 'asked for one of your files' },
  nda_request: { text: 'signed the NDA on your protected post' },
  // Only the author's copy names a person; the applicant's own receipt has no actor and keeps its title.
  application_request: { text: 'is interested in applying to your post' },
  post_liked: { text: 'liked your post' },
  post_published: { text: 'shared a new post' },
  connection_request: { text: 'sent you a connection request' },
  connection_accepted: { text: 'accepted your connection request' },
  connection_declined: { text: 'declined your connection request' },
};

export function notificationHeadline(notification: NotificationItem): NotificationHeadline {
  const action = ACTIONS[notification.type];
  const name = notification.actor?.fullName ?? null;
  if (action && name) return { actorName: name, text: action.text, quote: action.quote === true };
  return { actorName: null, text: notification.title, quote: false };
}
