import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import SettingsPage from './page';

jest.mock('next/navigation', () => ({
  usePathname: () => '/settings',
  useRouter: () => ({ push: jest.fn() }),
}));
jest.mock('@/shared/session/useMe', () => ({
  ...jest.requireActual('@/shared/session/useMe'),
  useMe: () => ({
    me: {
      username: 'asha', location: 'Chennai', about: 'Builds robots.', avatarUrl: '', coverUrl: '', personas: ['Student'],
      education: [], experience: [], skills: ['ros2'], languages: [], certifications: [], linkedin: '', portfolio: '',
    },
    error: null,
  }),
}));
jest.mock('@/features/wallet/credits', () => ({
  ...jest.requireActual('@/features/wallet/credits'),
  fetchCreditState: jest.fn().mockResolvedValue({
    status: 'ready',
    summary: { accountType: 'individual', balance: 2, canPublish: true },
  }),
}));

const reply = (status: number, body: unknown) =>
  Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) } as Response);

describe('Settings page', () => {
  const fetchMock = jest.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
    fetchMock.mockImplementation((url: string, init?: RequestInit) => {
      if (/\/api\/profile\/privacy$/.test(url)) {
        return init?.method === 'PUT'
          ? reply(200, { visibility: 'private', visibilityAudience: [], visibilityPeople: [], hideContactInfo: true })
          : reply(200, { visibility: 'public', visibilityAudience: [], visibilityPeople: [], hideContactInfo: true });
      }
      if (/\/api\/auth\/me$/.test(url)) {
        return reply(200, { fullName: 'Asha Rao', email: 'asha@example.in', emailVerified: true, authProvider: 'email', hasPassword: true, createdAt: '' });
      }
      if (/\/api\/messaging\/settings$/.test(url)) {
        return reply(200, {
          dmPolicy: 'connections', showPresence: false, emailAlerts: false,
          replyWindowEnabled: false, replyDays: 3, weeklySlots: 10,
          readReceipts: true, typingIndicators: true, suggestions: false, nudges: false,
          focusedInbox: false, postContext: true, senderScope: 'connections', autoArchiveDays: 0,
          isMentor: false,
        });
      }
      return reply(404, {});
    });
  });

  it('lists the sections of the Account Center, and marks the ones without a service as coming soon', async () => {
    render(<SettingsPage />);
    expect(screen.getByRole('heading', { name: 'Settings & privacy' })).toBeInTheDocument();
    // The settings-shaped skeleton first, until the account has answered.
    const skeleton = screen.getByTestId('settings-skeleton');
    expect(skeleton).toHaveAttribute('aria-busy', 'true');
    expect(skeleton).toHaveTextContent('Loading your settings…');
    expect(await screen.findByRole('navigation', { name: 'Breadcrumb' })).toHaveTextContent(/Settings\s*\/\s*My Account/);
    expect(screen.queryByTestId('settings-skeleton')).toBeNull();
    const nav = screen.getByRole('navigation', { name: 'Settings' });
    for (const label of ['Account Details', 'Privacy & Visibility', 'Password & Security', 'Resume & Portfolio', 'Preferences', 'Help & Legal', 'Notifications', 'Active Sessions', 'Account Deletion']) {
      expect(nav).toHaveTextContent(label);
    }
    expect(nav).not.toHaveTextContent('Your Profile');
    // Help & legal links to the real pages.
    const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(expect.arrayContaining(['/terms?from=settings', '/privacy?from=settings']));
    expect(screen.getAllByText('Soon').length).toBeGreaterThanOrEqual(2);
    // Active sessions is live: its own section, never marked Soon.
    expect(within(nav).getByText('Active Sessions').closest('a, button')).not.toHaveTextContent('Soon');
    expect(screen.getByRole('heading', { name: 'Active sessions' })).toBeInTheDocument();
    // What has no service behind it cannot be switched on: the buttons are disabled, not fake toggles.
    expect(await screen.findByRole('button', { name: 'Configure 2FA' })).toBeDisabled();
    // Deleting the account is real now: its own card, with a button that opens the confirmation.
    expect(screen.getByRole('button', { name: 'Delete my account' })).toBeEnabled();
    expect((await screen.findAllByText('2 credits')).length).toBeGreaterThan(0);
  });

  it('offers "Set password" to a Google-only account, not "Change password"', async () => {
    // A Google account with no password: /me says hasPassword:false.
    fetchMock.mockImplementation((url: string) => {
      if (/\/api\/auth\/me$/.test(url)) {
        return reply(200, {
          fullName: 'Google Person', email: 'google@example.in', emailVerified: true,
          authProvider: 'google', hasPassword: false, createdAt: '',
        });
      }
      if (/\/api\/profile\/privacy$/.test(url)) {
        return reply(200, { visibility: 'public', visibilityAudience: [], visibilityPeople: [], hideContactInfo: true });
      }
      return reply(404, {});
    });
    render(<SettingsPage />);
    expect(await screen.findByRole('button', { name: 'Set password' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Change password' })).toBeNull();
  });

  it('opens with the account banner and two figures, each linking to its card', async () => {
    render(<SettingsPage />);
    const glance = await screen.findByLabelText('At a glance');
    const hrefs = Array.from(glance.querySelectorAll('a')).map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['#account-details', '#privacy-visibility']);
    for (const title of ['Profile', 'Privacy']) expect(glance).toHaveTextContent(title);

    // Profile: a percentage and a real progress bar. The fixture has username, location, about,
    // personas and skills (5 of 9), so it is 56%.
    expect(within(glance).getByRole('progressbar', { name: 'Profile strength' })).toHaveAttribute('aria-valuenow', '56');
    // Privacy: the current visibility, and whether contact details are hidden.
    expect(glance).toHaveTextContent('Public');
    expect(glance).toHaveTextContent('Contact hidden');
    // Security now lives in the Password & Security card: the email is verified, the mobile number is
    // not on the account, contact details are hidden.
    const meter = await screen.findByLabelText('Security meter');
    expect(within(meter).getByRole('progressbar', { name: 'Security checks done' })).toHaveAttribute('aria-valuenow', '67');
    expect(meter).toHaveTextContent('Email verified (done)');
    expect(meter).toHaveTextContent('Mobile verified (not done)');
    expect(meter).toHaveTextContent('Contact details hidden (done)');
    expect(within(screen.getByLabelText('Your account')).getByText('Student')).toBeInTheDocument();
  });

  it('shows the account details as tiles with labelled actions, not unlabelled icons', async () => {
    render(<SettingsPage />);
    expect(await screen.findByText('asha@example.in')).toBeInTheDocument();
    // The name is in the banner at the top and in its own tile.
    expect(screen.getAllByText('Asha Rao')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Edit name' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Change email' })).toBeInTheDocument();
    // The email is verified, so there is nothing to verify; the mobile number has not been added.
    expect(screen.queryByRole('button', { name: 'Verify email' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Add mobile' })).toBeInTheDocument();
    expect(screen.getAllByText('Verified').length).toBeGreaterThan(0);
  });

  it('saves a privacy change through the real API', async () => {
    render(<SettingsPage />);
    const save = await screen.findByRole('button', { name: 'Save privacy changes' });
    expect(save).toBeDisabled();

    fireEvent.click(await screen.findByRole('radio', { name: /Private/ }));
    expect(save).toBeEnabled();
    fireEvent.click(save);

    // The page has several live regions (sessions too); the privacy card's says "Saved.".
    const saved = await screen.findByText('Saved.');
    expect(saved.closest('[role="status"]')).not.toBeNull();
    await waitFor(() => {
      const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT');
      expect(put?.[0]).toMatch(/\/api\/profile\/privacy$/);
      expect(JSON.parse(put?.[1].body).visibility).toBe('private');
    });
  });

  it('will not save a custom profile that names nobody', async () => {
    render(<SettingsPage />);
    await screen.findByRole('button', { name: 'Save privacy changes' });

    fireEvent.click(await screen.findByRole('radio', { name: /Custom/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save privacy changes' }));

    expect(await screen.findByText(/Choose at least one group or person/)).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(false);
  });

  it('shows the server message when a save is refused', async () => {
    fetchMock.mockImplementation((url: string, init?: RequestInit) => {
      if (/\/api\/profile\/privacy$/.test(url)) {
        return init?.method === 'PUT'
          ? reply(400, { message: ['Each person must be a valid username'] })
          : reply(200, { visibility: 'public', visibilityAudience: [], visibilityPeople: [], hideContactInfo: true });
      }
      return reply(404, {});
    });
    render(<SettingsPage />);
    await screen.findByRole('button', { name: 'Save privacy changes' });

    fireEvent.click(await screen.findByRole('switch', { name: 'Hide my contact details' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save privacy changes' }));
    // The notification card may also show its own alert here (its request is a 404 in this test).
    await screen.findByText('Each person must be a valid username');
    expect(screen.getAllByRole('alert').some((el) => /valid username/.test(el.textContent ?? ''))).toBe(true);
  });
});
