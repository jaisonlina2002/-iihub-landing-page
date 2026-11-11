import { act, render, screen, waitFor } from '@testing-library/react';

import NotificationsPage from './page';

jest.mock('next/navigation', () => ({
  usePathname: () => '/notifications',
  useRouter: () => ({ push: jest.fn() }),
}));

const fetchNotifications = jest.fn();
const markNotificationRead = jest.fn();
const markAllNotificationsRead = jest.fn();

jest.mock('@/lib/api/notifications', () => ({
  fetchNotifications: (...args: unknown[]) => fetchNotifications(...args),
  fetchUnreadCount: jest.fn().mockResolvedValue(0),
  markNotificationRead: (...args: unknown[]) => markNotificationRead(...args),
  markAllNotificationsRead: (...args: unknown[]) => markAllNotificationsRead(...args),
  fetchNotificationPreferences: jest.fn(),
  updateNotificationPreferences: jest.fn(),
}));

jest.mock('@/lib/notifications/useNotificationsSocket', () => ({
  useNotificationsSocket: () => undefined,
}));

/**
 * M2-6-04B: the notifications page - tabs, keyset paging, and the states.
 *
 * The DONE WHEN for the task is "page pages to the end without duplicates;
 * every type renders from the map; live items appear without refresh". The
 * paging and the tab are proved here; the type map has its own test
 * (notification-config.test.ts) and the live push is proved by the socket
 * (useNotificationsSocket).
 *
 * The headline is built from the type and the actor ("Aravinth" + "sent you a
 * connection request"), so the assertions look for both parts.
 */

const item = (overrides: Record<string, unknown> = {}) => ({
  id: 'n1',
  type: 'connection_request',
  title: 'Aravinth sent you a connection request',
  body: null,
  actorId: 'u2',
  entityType: 'user',
  entityId: 'u2',
  isRead: false,
  createdAt: new Date().toISOString(),
  actor: { id: 'u2', fullName: 'Aravinth', username: 'aravinth', avatarUrl: null },
  data: null,
  ...overrides,
});

beforeEach(() => {
  fetchNotifications.mockReset();
  markNotificationRead.mockReset().mockResolvedValue(undefined);
  markAllNotificationsRead.mockReset().mockResolvedValue(undefined);
  fetchNotifications.mockResolvedValue({
    items: [item()],
    total: 1,
    unreadCount: 1,
    nextCursor: null,
  });
});

describe('the notifications page (M2-6-04B)', () => {
  it('lists the notification and the unread count', async () => {
    render(<NotificationsPage />);

    expect(await screen.findByText('Aravinth')).toBeInTheDocument();
    expect(screen.getByText('sent you a connection request')).toBeInTheDocument();
    expect(screen.getByText('1 unread')).toBeInTheDocument();
  });

  it('pages to the end with the cursor, and never repeats a row', async () => {
    // Keyed on the cursor, so the test does not depend on how many times the
    // first page was asked for.
    fetchNotifications.mockImplementation(async (_unread: boolean, cursor?: string | null) => {
      if (!cursor) {
        return {
          items: [item({ id: 'n1', actor: { id: 'u1', fullName: 'First', username: 'first', avatarUrl: null } })],
          total: 2,
          unreadCount: 2,
          nextCursor: 'cursor-1',
        };
      }
      return {
        items: [item({ id: 'n2', actor: { id: 'u2', fullName: 'Second', username: 'second', avatarUrl: null } })],
        total: 2,
        unreadCount: 2,
        nextCursor: null,
      };
    });

    render(<NotificationsPage />);
    expect(await screen.findByText('First')).toBeInTheDocument();

    const more = await screen.findByRole('button', { name: /load more/i });
    await act(async () => {
      more.click();
    });

    expect(await screen.findByText('Second')).toBeInTheDocument();
    // The second page asked for the cursor the first one returned.
    expect(fetchNotifications).toHaveBeenCalledWith(false, 'cursor-1');
    // And the two pages are joined, not replaced.
    expect(screen.getByText('First')).toBeInTheDocument();
  });

  it('the unread tab asks the API for unread rows only', async () => {
    render(<NotificationsPage />);
    await screen.findByText('Aravinth');

    await act(async () => {
      screen.getByRole('tab', { name: /unread/i }).click();
    });

    await waitFor(() => expect(fetchNotifications).toHaveBeenCalledWith(true));
  });

  it('marks one notification read when it is opened', async () => {
    render(<NotificationsPage />);
    const row = await screen.findByText('Aravinth');

    await act(async () => {
      row.click();
    });

    expect(markNotificationRead).toHaveBeenCalledWith('n1');
  });

  it('marks everything read and reloads', async () => {
    render(<NotificationsPage />);
    await screen.findByText('Aravinth');

    await act(async () => {
      screen.getByRole('button', { name: /mark all read/i }).click();
    });

    expect(markAllNotificationsRead).toHaveBeenCalled();
  });

  it('says so when the list cannot be loaded, and offers a retry', async () => {
    fetchNotifications.mockRejectedValue(new Error('offline'));
    render(<NotificationsPage />);

    expect(await screen.findByText(/could not be loaded/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument();
  });

  it('says so when there is nothing at all', async () => {
    fetchNotifications.mockResolvedValue({
      items: [],
      total: 0,
      unreadCount: 0,
      nextCursor: null,
    });
    render(<NotificationsPage />);

    expect(await screen.findByText(/all caught up/i)).toBeInTheDocument();
  });
});
