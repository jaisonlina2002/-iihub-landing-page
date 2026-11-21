import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import NotificationBell from './NotificationBell';

const fetchNotifications = jest.fn();
const fetchUnreadCount = jest.fn();
const clearAllNotifications = jest.fn();
const removeNotification = jest.fn();
jest.mock('@/features/notification/api/notifications', () => ({
  fetchNotifications: (...a: unknown[]) => fetchNotifications(...a),
  fetchUnreadCount: (...a: unknown[]) => fetchUnreadCount(...a),
  clearAllNotifications: (...a: unknown[]) => clearAllNotifications(...a),
  removeNotification: (...a: unknown[]) => removeNotification(...a),
  markAllNotificationsRead: jest.fn(),
  markNotificationRead: jest.fn(),
}));
jest.mock('@/features/notification/useNotificationsSocket', () => ({ useNotificationsSocket: () => undefined }));
jest.mock('../../../shared/layout/BarPopover', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

const ITEM = {
  id: 'n1',
  type: 'comment',
  title: 'Asha replied to your review',
  body: null,
  isRead: false,
  createdAt: new Date().toISOString(),
  actor: null,
  entityType: 'post',
  entityId: 'p1',
};

describe('NotificationBell', () => {
  beforeEach(() => {
    fetchNotifications.mockReset().mockResolvedValue({ items: [ITEM], unreadCount: 1, nextCursor: null });
    fetchUnreadCount.mockReset().mockResolvedValue(1);
    clearAllNotifications.mockReset().mockResolvedValue({});
    removeNotification.mockReset().mockResolvedValue({});
  });

  it('removes one notification and lowers the unread badge', async () => {
    render(<NotificationBell />);
    await waitFor(() => expect(screen.getByText('Asha replied to your review')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Remove notification' }));
    await waitFor(() => expect(removeNotification).toHaveBeenCalledWith('n1'));
    await waitFor(() => expect(screen.queryByText('Asha replied to your review')).toBeNull());
    expect(screen.getByText(/all caught up/)).toBeInTheDocument();
  });

  it('clears all notifications only after asking', async () => {
    render(<NotificationBell />);
    await waitFor(() => expect(screen.getByText('Asha replied to your review')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
    expect(clearAllNotifications).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByText('Asha replied to your review')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    await waitFor(() => expect(clearAllNotifications).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText('Asha replied to your review')).toBeNull());
    expect(screen.getByText(/all caught up/)).toBeInTheDocument();
  });
});
