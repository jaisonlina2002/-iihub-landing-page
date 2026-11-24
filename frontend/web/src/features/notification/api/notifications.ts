import { apiClient } from '../../../shared/api-client/client';

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string | null;
  actorId: string | null;
  entityType: string | null;
  entityId: string | null;
  isRead: boolean;
  createdAt: string;
  /** The person who caused it (a like, a comment, a request); null for system events. */
  actor?: { id: string; fullName: string; username: string; avatarUrl: string | null } | null;
  /** For a custom alert match: which alert, who posted, and when it was published. */
  data?: {
    alertName?: string;
    ruleId?: string;
    source?: string;
    publishedAt?: string;
    /** An institution announcement: the groups it went to (empty = everyone confirmed). */
    audience?: string[];
  } | null;
}

export interface NotificationsResponse {
  items: NotificationItem[];
  /** Pass back as \`cursor\` for the next (older) page; null on the last page. */
  nextCursor: string | null;
  limit: number;
  unreadCount: number;
}

export interface NotificationPreferences {
  inApp: boolean;
  emailDigest: boolean;
  customJobs: boolean;
  customCity: boolean;
  customCollege: boolean;
  /** Which kinds of activity show in the bell. */
  inAppLikes: boolean;
  inAppComments: boolean;
  inAppConnections: boolean;
  inAppFollowing: boolean;
  inAppWallet: boolean;
  /** Custom alert matches in the notification centre (on by default). */
  inAppAlerts: boolean;
  /** Separate emails for credits added and credits spent (both off until chosen). */
  emailWalletTopup: boolean;
  emailWalletSpend: boolean;
  /** Account & Security cannot be switched off, in the notifications or by email. Always true. */
  accountSecurityInApp: true;
  accountSecurityEmail: true;
  /** The hour the digest is sent, 0-23, Indian Standard Time. */
  digestHour: number;
}

export async function fetchNotifications(unread = false, cursor?: string | null) {
  const params = new URLSearchParams({ limit: '20' });
  if (cursor) params.set('cursor', cursor);
  if (unread) params.set('unread', 'true');

  const { data } = await apiClient.get<NotificationsResponse>(
    `/api/notifications?${params.toString()}`,
  );
  return data;
}

/**
 * The person's unread institution announcements, newest first (the banner).
 * A server-side filter, so older ones are not missed behind other notifications.
 */
export async function fetchUnreadAnnouncements(limit = 3) {
  const params = new URLSearchParams({ type: 'college_announcement', unread: 'true', limit: String(limit) });
  const { data } = await apiClient.get<NotificationsResponse>(`/api/notifications?${params.toString()}`);
  return data.items;
}

export async function fetchUnreadCount() {
  const { data } = await apiClient.get<{ count: number }>(
    '/api/notifications/unread-count',
  );
  return data.count;
}

export async function markNotificationRead(id: string) {
  return apiClient.put(`/api/notifications/${id}/read`);
}

export async function markAllNotificationsRead() {
  return apiClient.post('/api/notifications/mark-all-read');
}

/** Removes every notification from the person's list. */
export async function clearAllNotifications() {
  return apiClient.post('/api/notifications/clear-all');
}

/** Removes one notification from the person's list. */
export async function removeNotification(id: string) {
  return apiClient.delete(`/api/notifications/${id}`);
}

export async function fetchNotificationPreferences() {
  const { data } = await apiClient.get<NotificationPreferences>(
    '/api/notifications/preferences',
  );
  return data;
}

export async function updateNotificationPreferences(
  preferences: Partial<NotificationPreferences>,
) {
  const { data } = await apiClient.put<NotificationPreferences>(
    '/api/notifications/preferences',
    preferences,
  );
  return data;
}
