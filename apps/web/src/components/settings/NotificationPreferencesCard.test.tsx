import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import NotificationPreferencesCard from './NotificationPreferencesCard';

const fetchPrefs = jest.fn();
const updatePrefs = jest.fn();
jest.mock('@/lib/api/notifications', () => ({
  fetchNotificationPreferences: (...a: unknown[]) => fetchPrefs(...a),
  updateNotificationPreferences: (...a: unknown[]) => updatePrefs(...a),
}));

const prefs = (over = {}) => ({
  inApp: true,
  emailDigest: false,
  customJobs: false,
  customCity: false,
  customCollege: false,
  inAppLikes: true,
  inAppComments: true,
  inAppConnections: true,
  inAppFollowing: true,
  inAppWallet: true,
  digestHour: 9,
  ...over,
});

describe('NotificationPreferencesCard', () => {
  beforeEach(() => {
    fetchPrefs.mockReset();
    updatePrefs.mockReset();
  });

  it('shows three groups, with the critical alerts locked on', async () => {
    fetchPrefs.mockResolvedValue(prefs());
    render(<NotificationPreferencesCard />);

    expect(await screen.findByRole('heading', { name: 'Always on' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'In the bell' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'By email' })).toBeInTheDocument();
    expect(screen.getByText('Application decisions')).toBeInTheDocument();
    expect(screen.getByText('Verification results')).toBeInTheDocument();
    // The locked rows have no switch.
    expect(screen.queryByRole('switch', { name: 'Application decisions' })).toBeNull();
  });

  it('saves a switch the moment it is flipped, with no Save button', async () => {
    fetchPrefs.mockResolvedValue(prefs());
    updatePrefs.mockResolvedValue(prefs({ inAppLikes: false }));
    render(<NotificationPreferencesCard />);

    await userEvent.click(await screen.findByRole('switch', { name: 'Likes' }));
    expect(updatePrefs).toHaveBeenCalledWith({ inAppLikes: false });
    expect(await screen.findByRole('status')).toHaveTextContent('Saved');
    expect(screen.getByRole('switch', { name: 'Likes' })).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByRole('button', { name: /save/i })).toBeNull();
  });

  it('puts a switch back and says so when the save fails', async () => {
    fetchPrefs.mockResolvedValue(prefs());
    updatePrefs.mockRejectedValue(new Error('down'));
    render(<NotificationPreferencesCard />);

    await userEvent.click(await screen.findByRole('switch', { name: 'Reviews and mentions' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be saved');
    expect(screen.getByRole('switch', { name: 'Reviews and mentions' })).toHaveAttribute('aria-checked', 'true');
  });

  it('greys the activity switches while the bell is off, and the email matches while the digest is off', async () => {
    fetchPrefs.mockResolvedValue(prefs({ inApp: false }));
    render(<NotificationPreferencesCard />);

    expect(await screen.findByRole('switch', { name: 'Likes' })).toBeDisabled();
    expect(screen.getByRole('switch', { name: 'Wallet and credits' })).toBeDisabled();
    expect(screen.getByRole('switch', { name: 'Jobs matching my profile' })).toBeDisabled();
    expect(screen.getByRole('switch', { name: 'Daily email digest' })).toBeEnabled();
  });

  it('turns the email matches on once the digest is on', async () => {
    fetchPrefs.mockResolvedValue(prefs({ emailDigest: true }));
    render(<NotificationPreferencesCard />);

    const jobs = await screen.findByRole('switch', { name: 'Jobs matching my profile' });
    await waitFor(() => expect(jobs).toBeEnabled());
    const group = jobs.closest('section') as HTMLElement;
    expect(within(group).getByText('Daily email digest')).toBeInTheDocument();
  });

  it('lets the person pick the hour of the digest, and saves it at once', async () => {
    fetchPrefs.mockResolvedValue(prefs({ emailDigest: true }));
    updatePrefs.mockResolvedValue(prefs({ emailDigest: true, digestHour: 18 }));
    render(<NotificationPreferencesCard />);

    const time = await screen.findByRole('combobox', { name: 'Digest time' });
    expect(time).toHaveValue('9');
    expect(within(time).getByRole('option', { name: '6:00 PM' })).toBeInTheDocument();

    await userEvent.selectOptions(time, '18');
    expect(updatePrefs).toHaveBeenCalledWith({ digestHour: 18 });
    expect(await screen.findByRole('status')).toHaveTextContent('Saved');
  });

  it('keeps the time and the digest choices greyed out until the digest is on', async () => {
    fetchPrefs.mockResolvedValue(prefs({ emailDigest: false }));
    render(<NotificationPreferencesCard />);

    expect(await screen.findByRole('combobox', { name: 'Digest time' })).toBeDisabled();
    expect(screen.getByRole('switch', { name: 'Jobs matching my profile' })).toBeDisabled();
    expect(screen.getByRole('switch', { name: 'Events in my city' })).toBeDisabled();
  });


});
