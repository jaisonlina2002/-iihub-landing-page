import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import AccountPage from './page';

jest.mock('@/components/app/useMe', () => ({
  useMe: () => ({ me: { username: 'asha', location: '', avatarUrl: '' }, error: null }),
}));
jest.mock('next/navigation', () => ({
  usePathname: () => '/account',
  useRouter: () => ({ push: jest.fn() }),
}));

const reply = (status: number, body: unknown) =>
  Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) } as Response);

const settings = (overrides: Record<string, unknown> = {}) => ({
  visibility: 'public',
  visibilityAudience: [],
  visibilityPeople: [],
  hideContactInfo: true,
  ...overrides,
});

const me = {
  fullName: 'Asha Rao',
  email: 'asha@example.in',
  phone: '+919876543210',
  accountType: 'individual',
  emailVerified: true,
  phoneVerified: false,
  createdAt: '2026-01-05T00:00:00.000Z',
};

describe('My account page', () => {
  const fetchMock = jest.fn();

  /**
   * Answers each request by what it is for, because the page asks for several
   * things at once: privacy (read and save), account details, the profile and
   * the stored resume. Anything not given here answers "not found".
   */
  function serve(routes: { privacy: Promise<Response>; save?: Promise<Response>; account?: unknown }) {
    fetchMock.mockImplementation((url: string, init?: RequestInit) => {
      if (/\/api\/profile\/privacy$/.test(url)) {
        return init?.method === 'PUT' ? (routes.save ?? reply(500, {})) : routes.privacy;
      }
      if (/\/api\/auth\/me$/.test(url) && routes.account) return reply(200, routes.account);
      if (/\/api\/account\//.test(url)) return reply(200, { message: 'ok', fullName: 'Asha Iyer' });
      return reply(404, {});
    });
  }

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  it('shows a read-only privacy summary and sends changes to Settings', async () => {
    serve({ privacy: reply(200, settings({ visibility: 'private', hideContactInfo: false })), account: me });
    render(<AccountPage />);

    expect(await screen.findByRole('heading', { name: 'My account' })).toBeInTheDocument();
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/api\/profile\/privacy$/);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ credentials: 'include' });
    expect(screen.getByText('Only you')).toBeInTheDocument();
    expect(screen.getByText('Shown on your profile')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Change in Settings/ })).toHaveAttribute('href', '/settings#privacy-visibility');
    // Nothing here can be edited: the privacy controls live in Settings.
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
  });

  it('shows who the account belongs to, and how to change the password', async () => {
    serve({ privacy: reply(200, settings()), account: me });
    render(<AccountPage />);

    expect((await screen.findAllByText('asha@example.in')).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('img', { name: 'Verified' }).length).toBeGreaterThan(0);
    expect(screen.getByText('+919876543210')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Individual' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Email me a code' })).toBeInTheDocument();
  });

  it('opens the profile editor instead of the setup wizard', async () => {
    serve({ privacy: reply(200, settings()), account: me });
    const heard: string[] = [];
    const listen = (e: Event) => heard.push((e as CustomEvent<string>).detail);
    window.addEventListener('iihub:edit-profile', listen);
    render(<AccountPage />);

    fireEvent.click(await screen.findByRole('button', { name: /Edit profile/ }));
    expect(heard).toEqual(['about']);
    expect(screen.queryByRole('link', { name: /profile-setup|setting up/i })).toBeNull();
    window.removeEventListener('iihub:edit-profile', listen);
  });

  it('keeps the page working when the account details cannot be read', async () => {
    serve({ privacy: reply(200, settings()) });
    render(<AccountPage />);

    expect(await screen.findByRole('heading', { name: 'My account' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /account details/i })).not.toBeInTheDocument();
  });

  it('asks a signed-out visitor to log in', async () => {
    serve({ privacy: reply(401, { message: 'Authentication required' }) });
    render(<AccountPage />);

    expect(await screen.findByRole('alert')).toHaveTextContent(/log in/i);
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
  });

  it('shows verified or not for the email and the mobile, with Verify only where it is needed', async () => {
    serve({ privacy: reply(200, settings()), account: me });
    render(<AccountPage />);

    await screen.findAllByText('asha@example.in');
    const row = (label: string) => screen.getByText(label, { selector: 'dt' }).closest('dl')!.parentElement!;
    // The status is an icon whose accessible name is the word.
    expect(within(row('Email')).getByRole('img', { name: 'Verified' })).toBeInTheDocument();
    expect(within(row('Email')).queryByRole('img', { name: 'Not verified' })).toBeNull();
    expect(within(row('Mobile')).getByRole('img', { name: 'Not verified' })).toBeInTheDocument();

    // Sign-up only verifies the email, so only the mobile offers "Verify".
    expect(screen.getAllByRole('button', { name: 'Verify' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Change' })).toHaveLength(2);
  });

  it('opens the change dialog for the mobile number', async () => {
    serve({ privacy: reply(200, settings()), account: me });
    render(<AccountPage />);
    await screen.findAllByText('asha@example.in');

    fireEvent.click(screen.getAllByRole('button', { name: 'Change' })[1]);
    expect(screen.getByRole('dialog', { name: 'Change mobile number' })).toBeInTheDocument();
  });

  it('calls the card "Verified user" and lets the name be edited', async () => {
    serve({ privacy: reply(200, settings()), account: me });
    render(<AccountPage />);

    expect(await screen.findByRole('img', { name: 'Verified user' })).toBeInTheDocument();
    expect(screen.queryByText('Email verified')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Edit name' }));
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Iyer' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }));

    await waitFor(() => {
      const patch = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH');
      expect(patch?.[0]).toMatch(/\/api\/account\/name$/);
      expect(JSON.parse(patch?.[1].body)).toEqual({ firstName: 'Asha', lastName: 'Iyer' });
    });
  });

  it('checks the new password before asking the server, then changes it', async () => {
    serve({ privacy: reply(200, settings()), account: me });
    render(<AccountPage />);
    await screen.findByLabelText('Current password');

    fireEvent.change(screen.getByLabelText('Current password'), { target: { value: 'Current@12345' } });
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'Brand@New12345' } });
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'Different@12345' } });
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
    expect(await screen.findByText('Passwords do not match.')).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => /\/api\/account\/password$/.test(url))).toBe(false);

    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'Brand@New12345' } });
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
    await waitFor(() => {
      const post = fetchMock.mock.calls.find(([url]) => /\/api\/account\/password$/.test(url));
      expect(JSON.parse(post?.[1].body)).toEqual({ currentPassword: 'Current@12345', newPassword: 'Brand@New12345' });
    });
    expect(await screen.findByRole('status')).toBeInTheDocument();
  });

  it('keeps the forgot-password code flow for someone who does not know the current one', async () => {
    serve({ privacy: reply(200, settings()), account: me });
    render(<AccountPage />);
    expect(await screen.findByText('Forgot your current password?')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Email me a code' })).toBeInTheDocument();
  });
});
