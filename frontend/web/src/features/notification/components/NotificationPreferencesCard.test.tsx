import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import NotificationPreferencesCard from './NotificationPreferencesCard';

const fetchPrefs = jest.fn();
const updatePrefs = jest.fn();
jest.mock('@/features/notification/api/notifications', () => ({
  fetchNotificationPreferences: (...a: unknown[]) => fetchPrefs(...a),
  updateNotificationPreferences: (...a: unknown[]) => updatePrefs(...a),
}));
const openAlertsModal = jest.fn();
jest.mock('@/features/notification/custom-alerts/modal', () => ({ openAlertsModal: (...a: unknown[]) => openAlertsModal(...a) }));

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
  inAppAlerts: true,
  emailWalletTopup: false,
  emailWalletSpend: false,
  accountSecurityInApp: true,
  accountSecurityEmail: true,
  digestHour: 9,
  ...over,
});

describe('NotificationPreferencesCard', () => {
  beforeEach(() => {
    fetchPrefs.mockReset();
    updatePrefs.mockReset();
    openAlertsModal.mockReset();
  });

  describe('Account & Security', () => {
    it('is locked on in the notification centre and by email, with no switch to turn either off', async () => {
      fetchPrefs.mockResolvedValue(prefs());
      render(<NotificationPreferencesCard />);

      const security = await screen.findByRole('region', { name: 'Account & Security' });
      expect(within(security).getByRole('img', { name: /Account and security in your notifications: always on/ })).toBeInTheDocument();
      expect(within(security).getByRole('img', { name: /Account and security by email: always on/ })).toBeInTheDocument();
      expect(within(security).queryAllByRole('switch')).toHaveLength(0);
      expect(within(security).getByText(/only notifications you cannot turn off/)).toBeInTheDocument();
    });

    it('stays locked on even when everything else is off', async () => {
      fetchPrefs.mockResolvedValue(prefs({ inApp: false, emailDigest: false, inAppWallet: false, inAppAlerts: false }));
      render(<NotificationPreferencesCard />);

      const security = await screen.findByRole('region', { name: 'Account & Security' });
      expect(within(security).getAllByText('Always on')).toHaveLength(2);
    });
  });

  describe('Activity, with the wallet inside it', () => {
    it('has no separate Wallet section: the wallet is one row of Activity', async () => {
      fetchPrefs.mockResolvedValue(prefs());
      render(<NotificationPreferencesCard />);

      await screen.findByRole('region', { name: 'Activity' });
      expect(screen.queryByRole('region', { name: 'Wallet' })).toBeNull();
      const activity = screen.getByRole('region', { name: 'Activity' });
      expect(within(activity).getByRole('switch', { name: 'Wallet' })).toHaveAttribute('aria-checked', 'true');
      expect(within(activity).getByRole('switch', { name: 'Email me about wallet activity' })).toHaveAttribute('aria-checked', 'false');
    });

    it('turns the one wallet email on or off for both credits added and credits spent', async () => {
      fetchPrefs.mockResolvedValue(prefs());
      updatePrefs.mockResolvedValue(prefs({ emailWalletTopup: true, emailWalletSpend: true }));
      render(<NotificationPreferencesCard />);

      await userEvent.click(await screen.findByRole('switch', { name: 'Email me about wallet activity' }));
      expect(updatePrefs).toHaveBeenCalledWith({ emailWalletTopup: true, emailWalletSpend: true });
      expect(await screen.findByRole('status')).toHaveTextContent('Saved');
      expect(screen.getByRole('switch', { name: 'Email me about wallet activity' })).toHaveAttribute('aria-checked', 'true');

      updatePrefs.mockResolvedValue(prefs());
      await userEvent.click(screen.getByRole('switch', { name: 'Email me about wallet activity' }));
      expect(updatePrefs).toHaveBeenLastCalledWith({ emailWalletTopup: false, emailWalletSpend: false });
    });

    it('shows the wallet email as on when either kind was already on', async () => {
      fetchPrefs.mockResolvedValue(prefs({ emailWalletSpend: true }));
      render(<NotificationPreferencesCard />);
      expect(await screen.findByRole('switch', { name: 'Email me about wallet activity' })).toHaveAttribute('aria-checked', 'true');
    });

    it('keeps each kind of social activity configurable and never forces it on', async () => {
      fetchPrefs.mockResolvedValue(prefs({ inAppLikes: false, inAppFollowing: false }));
      render(<NotificationPreferencesCard />);

      const activity = await screen.findByRole('region', { name: 'Activity' });
      expect(within(activity).getByRole('switch', { name: 'Likes' })).toHaveAttribute('aria-checked', 'false');
      expect(within(activity).getByRole('switch', { name: 'Reviews and mentions' })).toHaveAttribute('aria-checked', 'true');
      expect(within(activity).getByRole('switch', { name: 'Connections' })).toHaveAttribute('aria-checked', 'true');
      expect(within(activity).getByRole('switch', { name: 'Organisations you follow' })).toHaveAttribute('aria-checked', 'false');
    });

    it('saves a switch the moment it is flipped, with no Save button', async () => {
      fetchPrefs.mockResolvedValue(prefs());
      updatePrefs.mockResolvedValue(prefs({ inAppComments: false }));
      render(<NotificationPreferencesCard />);

      await userEvent.click(await screen.findByRole('switch', { name: 'Reviews and mentions' }));
      expect(updatePrefs).toHaveBeenCalledWith({ inAppComments: false });
      expect(screen.queryByRole('button', { name: /save/i })).toBeNull();
    });

    it('saves the master switch, and disables the kinds under it while it is off, but not the emails', async () => {
      fetchPrefs.mockResolvedValue(prefs());
      updatePrefs.mockResolvedValue(prefs({ inApp: false }));
      render(<NotificationPreferencesCard />);

      await userEvent.click(await screen.findByRole('switch', { name: 'Show activity in your notifications' }));
      expect(updatePrefs).toHaveBeenCalledWith({ inApp: false });
      expect(await screen.findByRole('status')).toHaveTextContent('Saved');
      expect(screen.getByRole('switch', { name: 'Likes' })).toBeDisabled();
      expect(screen.getByRole('switch', { name: 'Wallet' })).toBeDisabled();
      expect(screen.getByRole('switch', { name: 'Show custom alert matches in your notifications' })).toBeDisabled();
      expect(screen.getByRole('switch', { name: 'Email me about wallet activity' })).toBeEnabled();
    });

    it('puts a switch back and says so when the save fails', async () => {
      fetchPrefs.mockResolvedValue(prefs());
      updatePrefs.mockRejectedValue(new Error('down'));
      render(<NotificationPreferencesCard />);

      await userEvent.click(await screen.findByRole('switch', { name: 'Email me about wallet activity' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('could not be saved');
      expect(screen.getByRole('switch', { name: 'Email me about wallet activity' })).toHaveAttribute('aria-checked', 'false');
    });
  });

  describe('Custom alerts', () => {
    it('is a real on/off switch for alert matches in the notifications, not "always on"', async () => {
      fetchPrefs.mockResolvedValue(prefs());
      updatePrefs.mockResolvedValue(prefs({ inAppAlerts: false }));
      render(<NotificationPreferencesCard />);

      const alerts = await screen.findByRole('region', { name: 'Custom alerts' });
      const toggle = within(alerts).getByRole('switch', { name: 'Show custom alert matches in your notifications' });
      expect(toggle).toHaveAttribute('aria-checked', 'true');
      expect(within(alerts).queryByText('Always on')).toBeNull();

      await userEvent.click(toggle);
      expect(updatePrefs).toHaveBeenCalledWith({ inAppAlerts: false });
      expect(await screen.findByRole('status')).toHaveTextContent('Saved');
      expect(toggle).toHaveAttribute('aria-checked', 'false');
    });

    it('manages the alerts from inside the notification settings: the buttons open the alerts window, not a page', async () => {
      fetchPrefs.mockResolvedValue(prefs());
      render(<NotificationPreferencesCard />);

      const alerts = await screen.findByRole('region', { name: 'Custom alerts' });
      await userEvent.click(within(alerts).getByRole('button', { name: 'Manage custom alerts' }));
      expect(openAlertsModal).toHaveBeenLastCalledWith({ tab: 'alerts' });
      await userEvent.click(within(alerts).getByRole('button', { name: 'See all matching posts' }));
      expect(openAlertsModal).toHaveBeenLastCalledWith({ tab: 'matches' });
      expect(screen.queryByRole('link', { name: /alerts page/i })).toBeNull();
    });
  });

  describe('Daily email digest', () => {
    it('lets the person pick the hour once it is on, and saves it at once', async () => {
      fetchPrefs.mockResolvedValue(prefs({ emailDigest: true }));
      updatePrefs.mockResolvedValue(prefs({ emailDigest: true, digestHour: 18 }));
      render(<NotificationPreferencesCard />);

      const time = await screen.findByRole('combobox', { name: 'Digest time' });
      expect(time).toHaveValue('9');
      await userEvent.selectOptions(time, '18');
      expect(updatePrefs).toHaveBeenCalledWith({ digestHour: 18 });
      expect(await screen.findByRole('status')).toHaveTextContent('Saved');
    });

    it('keeps the time greyed out until the digest is on, says at most 10, and points to the privacy notice', async () => {
      fetchPrefs.mockResolvedValue(prefs({ emailDigest: false }));
      render(<NotificationPreferencesCard />);

      expect(await screen.findByRole('combobox', { name: 'Digest time' })).toBeDisabled();
      expect(screen.getByRole('region', { name: 'Daily email digest' })).toHaveTextContent('at most 10');
      expect(screen.getByRole('link', { name: 'How we use your data' })).toHaveAttribute('href', '/privacy?from=settings');
    });
  });
});
