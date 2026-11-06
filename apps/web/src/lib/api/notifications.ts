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
}

export interface NotificationsResponse {
  items: NotificationItem[];
  total: number;
  page: number;
  limit: number;
  unreadCount: number;
}

export interface NotificationPreferences {
  inApp: boolean;
  emailDigest: boolean;
  customJobs: boolean;
  customCity: boolean;
  customCollege: boolean;
}

export async function fetchNotifications(unread = false, page = 1) {
  const params = new URLSearchParams({
    page: String(page),
    limit: '20',
  });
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
