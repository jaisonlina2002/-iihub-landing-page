import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import SettingsPage from './page';

jest.mock('next/navigation', () => ({
  usePathname: () => '/settings',
  useRouter: () => ({ push: jest.fn() }),
}));
jest.mock('@/components/app/useMe', () => ({
  useMe: () => ({ me: { username: 'asha', location: 'Chennai', avatarUrl: '' }, error: null }),
}));
jest.mock('@/lib/posts/credits', () => ({
  ...jest.requireActual('@/lib/posts/credits'),
  fetchCreditState: jest.fn().mockResolvedValue({
    status: 'ready',
    summary: { accountType: 'individual', balance: 2, publishable: true },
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
        return reply(200, { fullName: 'Asha Rao', email: 'asha@example.in', emailVerified: true, createdAt: '' });
      }
      return reply(404, {});
    });
  });

  it('lists the sections and marks the ones without a service as coming soon', async () => {
    render(<SettingsPage />);
    expect(screen.getByRole('heading', { name: 'Settings & Preferences' })).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Settings' });
    expect(nav).toHaveTextContent('Privacy & Visibility');
    expect(nav).toHaveTextContent('Notifications & Alerts');
    expect(screen.getAllByText('Soon').length).toBeGreaterThanOrEqual(3);
    // A switched-off control is disabled, not a fake working toggle.
    expect(screen.getByRole('checkbox', { name: /Patent & research inquiries \(coming soon\)/ })).toBeDisabled();
    expect((await screen.findAllByText('2 credits')).length).toBeGreaterThan(0);
  });

  it('saves a privacy change through the real API', async () => {
    render(<SettingsPage />);
    const save = await screen.findByRole('button', { name: 'Save privacy rules' });
    expect(save).toBeDisabled();

    fireEvent.click(await screen.findByRole('radio', { name: /Private/ }));
    expect(save).toBeEnabled();
    fireEvent.click(save);

    expect(await screen.findByRole('status')).toHaveTextContent('Saved.');
    await waitFor(() => {
      const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT');
      expect(put?.[0]).toMatch(/\/api\/profile\/privacy$/);
      expect(JSON.parse(put?.[1].body).visibility).toBe('private');
    });
  });
});
