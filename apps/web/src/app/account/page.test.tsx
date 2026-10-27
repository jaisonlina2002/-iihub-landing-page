import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import AccountPage from './page';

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
      return reply(404, {});
    });
  }

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  it('loads and shows the saved privacy settings', async () => {
    serve({ privacy: reply(200, settings({ visibility: 'private', hideContactInfo: false })) });
    render(<AccountPage />);

    expect(await screen.findByRole('heading', { name: 'My account' })).toBeInTheDocument();
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/api\/profile\/privacy$/);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ credentials: 'include' });
    expect(screen.getByRole('radio', { name: /Private/ })).toBeChecked();
    expect(screen.getByRole('switch', { name: 'Hide my contact details' })).toHaveAttribute('aria-checked', 'false');
  });

  it('shows who the account belongs to, and how to change the password', async () => {
    serve({ privacy: reply(200, settings()), account: me });
    render(<AccountPage />);

    expect((await screen.findAllByText('asha@example.in')).length).toBeGreaterThan(0);
    expect(screen.getByText('Verified')).toBeInTheDocument();
    expect(screen.getByText('+919876543210')).toBeInTheDocument();
    expect(screen.getByText('Individual')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Email me a code' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /coming soon/i })).toBeInTheDocument();
  });

  it('keeps the page working when the account details cannot be read', async () => {
    serve({ privacy: reply(200, settings()) });
    render(<AccountPage />);

    expect(await screen.findByRole('heading', { name: 'My account' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /account details/i })).not.toBeInTheDocument();
  });

  it('only enables Save once something changed, then saves in API names', async () => {
    serve({
      privacy: reply(200, settings()),
      save: reply(200, settings({ visibility: 'custom', visibilityAudience: ['college'], visibilityPeople: ['ravi.s'] })),
    });
    render(<AccountPage />);
    const save = await screen.findByRole('button', { name: 'Save changes' });
    expect(save).toBeDisabled();

    fireEvent.click(screen.getByRole('radio', { name: /Custom/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /College/ }));
    const box = screen.getByLabelText('Specific people');
    fireEvent.change(box, { target: { value: '@Ravi.S' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(save).toBeEnabled();

    fireEvent.click(save);
    expect(await screen.findByText('Saved.')).toBeInTheDocument();

    const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT');
    expect(put?.[0]).toMatch(/\/api\/profile\/privacy$/);
    expect(JSON.parse(put?.[1].body)).toEqual({
      visibility: 'custom',
      visibilityAudience: ['college'],
      visibilityPeople: ['ravi.s'],
      hideContactInfo: true,
    });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled());
  });

  it('will not save a custom profile that names nobody', async () => {
    serve({ privacy: reply(200, settings()) });
    render(<AccountPage />);
    await screen.findByRole('heading', { name: 'My account' });

    fireEvent.click(screen.getByRole('radio', { name: /Custom/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Choose at least one group or person');
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(false);
  });

  it('shows the server message when a save is refused', async () => {
    serve({
      privacy: reply(200, settings()),
      save: reply(400, { message: ['Each person must be a valid username'] }),
    });
    render(<AccountPage />);
    await screen.findByRole('heading', { name: 'My account' });

    fireEvent.click(screen.getByRole('switch', { name: 'Hide my contact details' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Each person must be a valid username');
  });

  it('asks a signed-out visitor to log in', async () => {
    serve({ privacy: reply(401, { message: 'Authentication required' }) });
    render(<AccountPage />);

    expect(await screen.findByRole('alert')).toHaveTextContent(/log in/i);
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
  });
});
