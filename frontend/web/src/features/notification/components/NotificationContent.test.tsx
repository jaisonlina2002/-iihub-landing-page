import { render, screen } from '@testing-library/react';

import type { NotificationItem } from '@/features/notification/api/notifications';

import NotificationContent from './NotificationContent';

const item = (over: Partial<NotificationItem>): NotificationItem => ({
  id: 'n1',
  type: 'comment',
  title: 'New comment on your post',
  body: 'Great work on the sensor',
  actorId: 'u2',
  entityType: 'post',
  entityId: 'p1',
  isRead: false,
  createdAt: '2026-11-07T06:00:00.000Z',
  actor: { id: 'u2', fullName: 'Random Stack', username: 'randomstack', avatarUrl: null },
  ...over,
});

describe('NotificationContent', () => {
  it('names the person, says what they did, and quotes the comment', () => {
    render(<NotificationContent notification={item({})} />);
      // The name opens their profile.
      expect(screen.getByRole('link', { name: 'Random Stack' })).toHaveAttribute(
        'href',
        '/profile/randomstack',
      );
    expect(screen.getByText(/reviewed your post/)).toBeInTheDocument();
    expect(screen.getByText('\u201CGreat work on the sensor\u201D')).toBeInTheDocument();
    expect(screen.getByText('RS')).toBeInTheDocument();
  });

  it('shows the post name unquoted for a like', () => {
    render(<NotificationContent notification={item({ type: 'post_liked', body: 'Fund for new project' })} />);
    expect(screen.getByText(/liked your post/)).toBeInTheDocument();
    expect(screen.getByText('Fund for new project')).toBeInTheDocument();
  });

  it('falls back to the title when there is no person behind it', () => {
    render(<NotificationContent notification={item({ type: 'wallet_change', title: 'Credit charged to publish post', body: null, actor: null })} />);
    expect(screen.getByText('Credit charged to publish post')).toBeInTheDocument();
    expect(screen.queryByText('Random Stack')).toBeNull();
  });

  it('keeps the old wording for a notification written before names were sent', () => {
    render(<NotificationContent notification={item({ actor: null })} />);
    expect(screen.getByText('New comment on your post')).toBeInTheDocument();
  });
});

describe('NotificationContent for an alert match', () => {
  it('shows the post title, who posted, when, a short description and the alert name', () => {
    render(
      <NotificationContent
        notification={{
          id: 'n1',
          type: 'custom_match',
          title: 'Data Analyst',
          body: 'SQL and Python required',
          actorId: 'u1',
          entityType: 'post',
          entityId: 'p1',
          isRead: false,
          createdAt: '2026-11-08T10:00:00.000Z',
          actor: { id: 'u1', fullName: 'Asha Rao', username: 'asha', avatarUrl: null },
          data: { alertName: 'Jobs in Trichy', source: 'Acme Labs', publishedAt: '2026-11-08T09:00:00.000Z' },
        }}
      />,
    );

    expect(screen.getByText('Data Analyst')).toBeInTheDocument();
    expect(screen.getByText(/by Acme Labs · published/)).toBeInTheDocument();
    expect(screen.getByText('SQL and Python required')).toBeInTheDocument();
    expect(screen.getByText('Alert: Jobs in Trichy')).toBeInTheDocument();
  });
});
