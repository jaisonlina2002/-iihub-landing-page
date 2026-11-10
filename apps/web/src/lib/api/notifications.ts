/**
 * Notifications: what happened to the signed-in person's posts and
 * applications — likes, reshares, comments, org decisions and application
 * outcomes. Read only by the recipient.
 */

import { API_BASE_URL } from './client';

export type NotificationType =
  | 'like'
  | 'reshare'
  | 'comment'
  | 'org_approved'
  | 'org_rejected'
  | 'org_suspended'
  | 'org_reinstated'
  | 'application_shortlisted'
  | 'application_rejected';

export interface Notification {
  id: string;
  type: NotificationType;
  read: boolean;
  createdAt: string;
  /** The actor who triggered the notification, when known. */
  actor: { name: string; avatarUrl: string | null } | null;
  /** The post the notification refers to, when applicable. */
  post: { id: string; title: string | null; postType: string } | null;
  /** The application the notification refers to, when applicable. */
  application: {
    id: string;
    postId: string;
    postTitle: string | null;
  } | null;
}

export class NotificationsError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = 'NotificationsError';
    this.status = status;
  }
}

const FALLBACKS: Record<number, string> = {
  401: 'Please sign in first.',
  403: 'Notifications are only available to signed-in accounts.',
};

async function call<T>(path: string, init: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { ...init, credentials: 'include' });
  } catch {
    throw new NotificationsError('Cannot reach the server. Check your connection.');
  }

  let data: { message?: string } | null = null;
  try {
    data = (await response.json()) as { message?: string } | null;
  } catch {
    // no JSON body
  }

  if (!response.ok) {
    const message =
      (data && typeof data.message === 'string' && data.message) ||
      FALLBACKS[response.status] ||
      'Something went wrong. Please try again.';
    throw new NotificationsError(message, response.status);
  }
  return data as unknown as T;
}

/** The recipient's notifications, newest first, keyset-cursor paged. */
export const listNotifications = (
  cursor?: string,
  limit?: number
) =>
  call<{ notifications: Notification[]; nextCursor: string | null }>(
    `/api/notifications?cursor=${encodeURIComponent(cursor ?? '')}&limit=${limit ?? 50}`,
    { method: 'GET' }
  );

/** Whether the recipient has at least one unread notification (bell badge). */
export const notificationHasUnread = () =>
  call<{ unreadCount: number }>('/api/notifications/has-unread', {
    method: 'GET',
  }).then((r) => (r.unreadCount > 0 ? 1 : 0));

/** Mark one notification as read. */
export const markNotificationRead = (id: string) =>
  call<{ id: string; read: boolean }>(
    `/api/notifications/${encodeURIComponent(id)}/read`,
    { method: 'POST' }
  );

/** Mark all of the recipient's notifications as read. */
export const markAllNotificationsRead = () =>
  call<{ count: number }>('/api/notifications/read-all', { method: 'POST' });
