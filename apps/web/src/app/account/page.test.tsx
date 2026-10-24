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

describe('My account page', () => {
  const fetchMock = jest.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  it('loads and shows the saved privacy settings', async () => {
    fetchMock.mockReturnValueOnce(reply(200, settings({ visibility: 'private', hideContactInfo: false })));
    render(<AccountPage />);

    expect(await screen.findByRole('heading', { name: 'My account' })).toBeInTheDocument();
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/api\/profile\/privacy$/);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ credentials: 'include' });
    expect(screen.getByRole('radio', { name: /Private/ })).toBeChecked();
    expect(screen.getByRole('switch', { name: 'Hide my contact details' })).toHaveAttribute('aria-checked', 'false');
  });

  it('only enables Save once something changed, then saves in API names', async () => {
    fetchMock
      .mockReturnValueOnce(reply(200, settings()))
      .mockReturnValueOnce(
        reply(200, settings({ visibility: 'custom', visibilityAudience: ['college'], visibilityPeople: ['ravi.s'] })),
      );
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

    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toMatch(/\/api\/profile\/privacy$/);
    expect(init.method).toBe('PUT');
    expect(JSON.parse(init.body)).toEqual({
      visibility: 'custom',
      visibilityAudience: ['college'],
      visibilityPeople: ['ravi.s'],
      hideContactInfo: true,
    });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled());
  });

  it('will not save a custom profile that names nobody', async () => {
    fetchMock.mockReturnValueOnce(reply(200, settings()));
    render(<AccountPage />);
    await screen.findByRole('heading', { name: 'My account' });

    fireEvent.click(screen.getByRole('radio', { name: /Custom/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Choose at least one group or person');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('shows the server message when a save is refused', async () => {
    fetchMock
      .mockReturnValueOnce(reply(200, settings()))
      .mockReturnValueOnce(reply(400, { message: ['Each person must be a valid username'] }));
    render(<AccountPage />);
    await screen.findByRole('heading', { name: 'My account' });

    fireEvent.click(screen.getByRole('switch', { name: 'Hide my contact details' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Each person must be a valid username');
  });

  it('asks a signed-out visitor to log in', async () => {
    fetchMock.mockReturnValueOnce(reply(401, { message: 'Authentication required' }));
    render(<AccountPage />);

    expect(await screen.findByRole('alert')).toHaveTextContent(/log in/i);
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
  });
});
