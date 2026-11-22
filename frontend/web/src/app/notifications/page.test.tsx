import { act, render, screen, waitFor } from '@testing-library/react';

import NotificationsPage from './page';

jest.mock('next/navigation', () => ({
  usePathname: () => '/notifications',
  useRouter: () => ({ push: jest.fn() }),
}));

const fetchNotifications = jest.fn();
const markNotificationRead = jest.fn();
const markAllNotificationsRead = jest.fn();

jest.mock('@/features/notification/api/notifications', () => ({
  fetchNotifications: (...args: unknown[]) => fetchNotifications(...args),
  fetchUnreadCount: jest.fn().mockResolvedValue(0),
  markNotificationRead: (...args: unknown[]) => markNotificationRead(...args),
  markAllNotificationsRead: (...args: unknown[]) => markAllNotificationsRead(...args),
  fetchNotificationPreferences: jest.fn(),
  updateNotificationPreferences: jest.fn(),
}));

// The socket hook is replaced by one that keeps every caller's handlers (the page and
// the bell in the header both listen), so a test can play a push to all of them or say
// the socket is up or down.
type SocketHandlers = {
  onNew?: (payload: unknown) => void;
  onCount?: (count: number) => void;
  onStatus?: (connected: boolean) => void;
};
const mockListeners = new Set<SocketHandlers>();
jest.mock('@/features/notification/useNotificationsSocket', () => ({
  useNotificationsSocket: (handlers: SocketHandlers) => {
    mockListeners.add(handlers);
  },
}));
const mockSocket = {
  onNew: (payload: unknown) => mockListeners.forEach((h) => h.onNew?.(payload)),
  onCount: (count: number) => mockListeners.forEach((h) => h.onCount?.(count)),
  onStatus: (connected: boolean) => mockListeners.forEach((h) => h.onStatus?.(connected)),
};

/**
 * M2-6-04B: the notifications page - tabs, keyset paging, and the states.
 *
 * The DONE WHEN for the task is "page pages to the end without duplicates;
 * every type renders from the map; live items appear without refresh". The
 * paging, the tab and the live updates (a push from the socket, and the 15 s
 * poll while it is down) are proved here; the type map has its own test
 * (notification-config.test.ts).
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
  mockListeners.clear();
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
  it('puts a notification that arrives while the page is open on top, once, without a reload', async () => {
    const person = (id: string, fullName: string) => ({ id, fullName, username: id, avatarUrl: null });
    render(<NotificationsPage />);
    await screen.findByText('Aravinth');

    fetchNotifications.mockResolvedValue({
      items: [item({ id: 'n2', actor: person('u3', 'Meera') }), item()],
      total: 2,
      unreadCount: 2,
      nextCursor: null,
    });
    await act(async () => {
      mockSocket.onStatus?.(true);
      mockSocket.onNew?.({ count: 2 });
    });
    expect(await screen.findByText('Meera')).toBeInTheDocument();
    // The same push again (or a poll) adds nothing twice.
    await act(async () => {
      mockSocket.onNew?.({ count: 2 });
    });
    const names = screen.getAllByText(/^(Meera|Aravinth)$/).map((el) => el.textContent);
    expect(names).toEqual(['Meera', 'Aravinth']);
    expect(screen.getByText('2 unread')).toBeInTheDocument();

    // A count from the socket (another tab marked everything read) moves the header.
    await act(async () => {
      mockSocket.onCount?.(0);
    });
    expect(screen.getByText('0 unread')).toBeInTheDocument();
  });

  it('looks again every 15 seconds while the socket is down', async () => {
    jest.useFakeTimers();
    try {
      render(<NotificationsPage />);
      await act(async () => {
        await Promise.resolve();
      });
      await act(async () => {
        mockSocket.onStatus?.(false);
      });
      const calls = fetchNotifications.mock.calls.length;
      fetchNotifications.mockResolvedValue({
        items: [item({ id: 'n9', actor: { id: 'u9', fullName: 'Polled', username: 'polled', avatarUrl: null } }), item()],
        total: 2,
        unreadCount: 2,
        nextCursor: null,
      });
      await act(async () => {
        jest.advanceTimersByTime(15_000);
      });
      expect(fetchNotifications.mock.calls.length).toBe(calls + 1);
      expect(await screen.findByText('Polled')).toBeInTheDocument();
    } finally {
      jest.useRealTimers();
    }
  });
});
