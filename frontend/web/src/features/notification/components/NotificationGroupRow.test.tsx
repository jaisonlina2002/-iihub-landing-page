import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { NotificationItem } from '@/features/notification/api/notifications';
import { groupNotifications } from '@/features/notification/group';

import NotificationGroupRow from './NotificationGroupRow';

const openAlertsModal = jest.fn();
jest.mock('@/features/notification/custom-alerts/modal', () => ({ openAlertsModal: (...a: unknown[]) => openAlertsModal(...a) }));

const match = (id: string, isRead = false): NotificationItem => ({
  id,
  type: 'custom_match',
  title: `Data Analyst ${id}`,
  body: 'SQL and Python',
  actorId: 'u1',
  entityType: 'post',
  entityId: `p-${id}`,
  isRead,
  createdAt: '2026-11-08T10:00:00.000Z',
  actor: { id: 'u1', fullName: 'Asha Rao', username: 'asha', avatarUrl: null },
  data: { ruleId: 'r1', alertName: 'Data Analyst jobs in Trichy', source: 'Acme Labs', publishedAt: '2026-11-08T09:00:00.000Z' },
});

const group = () => {
  const row = groupNotifications([match('1'), match('2', true), match('3')])[0]!;
  if (row.kind !== 'group') throw new Error('expected a group');
  return row;
};

describe('NotificationGroupRow', () => {
  beforeEach(() => openAlertsModal.mockReset());

  it('says how many new matches there are for the alert, and opens the alerts window to see them all', async () => {
    render(<NotificationGroupRow group={group()} onOpen={jest.fn()} footerFor={() => null} />);

    expect(screen.getByText('3 new matches')).toBeInTheDocument();
    expect(screen.getByText(/Data Analyst jobs in Trichy/)).toBeInTheDocument();
    expect(screen.getByText(/2 unread/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'View all 3 matches' }));
    expect(openAlertsModal).toHaveBeenCalledWith({ tab: 'matches', ruleId: 'r1' });
    expect(screen.queryByRole('link')).toBeNull(); // a window, not a page
  });

  it('lists every individual match when opened, each one openable on its own', async () => {
    const onOpen = jest.fn();
    render(<NotificationGroupRow group={group()} onOpen={onOpen} footerFor={() => null} />);

    expect(screen.queryByText('Data Analyst 1')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: /3 new matches/ }));

    const list = screen.getByRole('list');
    expect(within(list).getAllByRole('button')).toHaveLength(3);
    expect(within(list).getByText('Data Analyst 2')).toBeInTheDocument();
    await userEvent.click(within(list).getByText('Data Analyst 3'));
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: '3' }));
  });

  it('can be closed again', async () => {
    render(<NotificationGroupRow group={group()} onOpen={jest.fn()} footerFor={() => null} />);
    const toggle = screen.getByRole('button', { name: /3 new matches/ });
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('list')).toBeNull();
  });
});
