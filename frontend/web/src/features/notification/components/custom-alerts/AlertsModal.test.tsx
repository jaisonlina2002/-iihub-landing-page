import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { openAlertsModal } from '@/features/notification/custom-alerts/modal';

import AlertsModal from './AlertsModal';
import AlertsModalHost from './AlertsModalHost';

const listAlerts = jest.fn();
const fetchAlertHistory = jest.fn();
jest.mock('@/features/notification/api/alerts', () => ({
  listAlerts: (...a: unknown[]) => listAlerts(...a),
  fetchAlertHistory: (...a: unknown[]) => fetchAlertHistory(...a),
  createAlert: jest.fn(),
  updateAlert: jest.fn(),
  deleteAlert: jest.fn(),
  lookupPlaces: jest.fn(),
  parseAlert: jest.fn(),
}));

const alertRow = (over: Record<string, unknown> = {}) => ({
  id: 'a1',
  name: 'Jobs in Trichy',
  enabled: true,
  bell: true,
  email: false,
  createdAt: '',
  originalQuery: null,
  matchCount: 2,
  lastMatchedAt: '2026-11-08T10:00:00.000Z',
  conditions: { postTypes: ['job_opening'] },
  ...over,
});
const match = (over: Record<string, unknown> = {}) => ({
  id: 'm1',
  matchedAt: '2026-11-08T10:00:00.000Z',
  emailed: false,
  inBell: true,
  alert: { id: 'a1', name: 'Jobs in Trichy', email: false },
  post: { id: 'p1', title: 'Data Analyst', excerpt: 'SQL and Python', postType: 'job_opening', publishedAt: '2026-11-08T09:00:00.000Z', by: 'Acme Labs' },
  ...over,
});

beforeEach(() => {
  listAlerts.mockReset().mockResolvedValue({ items: [alertRow(), alertRow({ id: 'a2', name: 'Hackathons' })], limits: { alerts: 5, email: 5 }, labels: { school: {}, org: {} } });
  fetchAlertHistory.mockReset().mockResolvedValue({ items: [match()], nextCursor: null });
});

describe('AlertsModal', () => {
  it('is a dialog over the page with my alerts and matches, not a page', async () => {
    const onClose = jest.fn();
    render(<AlertsModal onClose={onClose} />);

    const dialog = screen.getByRole('dialog', { name: 'Custom alerts' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(within(dialog).getByRole('tab', { name: 'My alerts' })).toHaveAttribute('aria-selected', 'true');
    expect(await within(dialog).findByText('Jobs in Trichy')).toBeInTheDocument();
  });

  it('closes with the button, Escape, and a click outside, and not on a click inside', async () => {
    const onClose = jest.fn();
    const { container } = render(<AlertsModal onClose={onClose} />);
    await screen.findByText('Jobs in Trichy');

    await userEvent.click(screen.getByRole('button', { name: 'Close custom alerts' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(2);
    await userEvent.click(screen.getByRole('dialog'));
    expect(onClose).toHaveBeenCalledTimes(2);
    await userEvent.pointer({ keys: '[MouseLeft]', target: container.firstElementChild as Element });
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('shows every match on the Matches tab with its title, author, excerpt, dates and alert, and links to the post', async () => {
    render(<AlertsModal initialTab="matches" onClose={jest.fn()} />);

    const link = await screen.findByRole('link', { name: /Data Analyst/ });
    expect(link).toHaveAttribute('href', '/post/p1');
    expect(screen.getByText('by Acme Labs')).toBeInTheDocument();
    expect(screen.getByText('SQL and Python')).toBeInTheDocument();
    expect(screen.getByText('Alert: Jobs in Trichy')).toBeInTheDocument();
    expect(screen.getByText('In your notifications')).toBeInTheDocument();
    expect(fetchAlertHistory).toHaveBeenCalledWith({ ruleId: undefined, cursor: null });
  });

  it('jumps from an alert to its matches with View matches, filtered to that alert', async () => {
    render(<AlertsModal onClose={jest.fn()} />);
    await userEvent.click((await screen.findAllByRole('button', { name: /View matches/ }))[0]!);

    expect(await screen.findByRole('heading', { name: /Matches for .Jobs in Trichy./ })).toBeInTheDocument();
    expect(fetchAlertHistory).toHaveBeenLastCalledWith({ ruleId: 'a1', cursor: null });
    expect(screen.getByRole('tab', { name: 'Matches' })).toHaveAttribute('aria-selected', 'true');
  });

  it('opens on one alert\'s matches when asked, and the filter can change it', async () => {
    render(<AlertsModal initialTab="matches" initialRuleId="a1" onClose={jest.fn()} />);
    await screen.findByRole('heading', { name: /Matches for/ });
    await userEvent.selectOptions(screen.getByLabelText('Filter by alert'), 'a2');
    await waitFor(() => expect(fetchAlertHistory).toHaveBeenLastCalledWith({ ruleId: 'a2', cursor: null }));
  });

  it('keeps every match: pages with Show more and never caps at 10', async () => {
    fetchAlertHistory.mockResolvedValueOnce({ items: Array.from({ length: 10 }, (_, i) => match({ id: `m${i}`, post: { ...match().post, id: `p${i}`, title: `Post ${i}` } })), nextCursor: 'c1' });
    fetchAlertHistory.mockResolvedValueOnce({ items: [match({ id: 'm10', post: { ...match().post, id: 'p10', title: 'Post 10' } })], nextCursor: null });
    render(<AlertsModal initialTab="matches" onClose={jest.fn()} />);

    await userEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    expect(await screen.findByRole('link', { name: /Post 10/ })).toBeInTheDocument();
    expect(screen.getAllByRole('link')).toHaveLength(11);
    expect(fetchAlertHistory).toHaveBeenLastCalledWith({ ruleId: undefined, cursor: 'c1' });
  });

  it('says plainly when nothing matched yet, and when the list cannot be read', async () => {
    fetchAlertHistory.mockResolvedValue({ items: [], nextCursor: null });
    const { unmount } = render(<AlertsModal initialTab="matches" onClose={jest.fn()} />);
    expect(await screen.findByText('No matches yet.')).toBeInTheDocument();
    unmount();

    fetchAlertHistory.mockRejectedValue(new Error('down'));
    render(<AlertsModal initialTab="matches" onClose={jest.fn()} />);
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
  });

  it('shows an emailed alert\'s match as waiting for the digest, then as sent', async () => {
    const emailed = { id: 'a1', name: 'Jobs in Trichy', email: true };
    fetchAlertHistory.mockResolvedValue({
      items: [match({ alert: emailed }), match({ id: 'm2', alert: emailed, emailed: true, post: { ...match().post, id: 'p2', title: 'Second' } })],
      nextCursor: null,
    });
    render(<AlertsModal initialTab="matches" onClose={jest.fn()} />);
    expect(await screen.findByText(/Waiting for your next email digest/)).toBeInTheDocument();
    expect(screen.getByText(/Sent by email/)).toBeInTheDocument();
  });
});

describe('AlertsModalHost', () => {
  it('stays closed until something asks, then opens on the part it was asked for, from anywhere', async () => {
    render(<AlertsModalHost />);
    expect(screen.queryByRole('dialog')).toBeNull();

    act(() => openAlertsModal({ tab: 'matches', ruleId: 'a1' }));
    expect(await screen.findByRole('dialog', { name: 'Custom alerts' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: /Matches for/ })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Close custom alerts' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens from an address such as /notifications?alerts=1 (the digest email link), and takes the request out of the address', async () => {
    window.history.pushState(null, '', '/notifications?alerts=1');
    render(<AlertsModalHost />);

    expect(await screen.findByRole('dialog', { name: 'Custom alerts' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Matches' })).toHaveAttribute('aria-selected', 'true');
    expect(window.location.search).toBe('');
    window.history.pushState(null, '', '/');
  });
});
