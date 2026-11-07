import { apiClient } from './client';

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
