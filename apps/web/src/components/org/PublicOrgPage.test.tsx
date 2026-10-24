import { fireEvent, render, screen } from '@testing-library/react';
import PublicOrgPage from './PublicOrgPage';

const page = (overrides: Record<string, unknown> = {}) => ({
  kind: 'organization',
  id: 'org-1',
  slug: 'acme-labs',
  name: 'Acme Labs',
  type: 'startup',
  domain: 'acme.test',
  verified: true,
  canManage: false,
  profile: {
    about: 'We build research tools.', city: 'Kochi', website: 'https://acme.example',
    linkedinUrl: null, contactEmail: 'hello@acme.example', tagline: 'Tools for builders',
    industry: 'Software', sizeBand: '11-50', foundedYear: 2019, address: null,
    state: null, establishedYear: null, accreditation: null,
  },
  ...overrides,
});

const reply = (status: number, body: unknown) =>
  Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) } as Response);

describe('Public organisation page', () => {
  const fetchMock = jest.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  it('loads the page for the slug and shows Home and About only', async () => {
    fetchMock.mockReturnValueOnce(reply(200, page()));
    render(<PublicOrgPage kind="organization" slug="acme-labs" />);

    expect(await screen.findByRole('heading', { name: 'Acme Labs' })).toBeInTheDocument();
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/api\/pages\/organization\/acme-labs$/);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ credentials: 'include' });

    expect(screen.getByText('We build research tools.')).toBeInTheDocument();
    expect(screen.getByText('Tools for builders')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Home' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'About' })).toBeInTheDocument();

    // The owner's parts are not here for a visitor.
    expect(screen.queryByRole('tab', { name: 'Dashboard' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Edit page' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sign out' })).not.toBeInTheDocument();
    expect(screen.queryByText(/% complete/)).not.toBeInTheDocument();
  });

  it('shows the details on the About tab', async () => {
    fetchMock.mockReturnValueOnce(reply(200, page()));
    render(<PublicOrgPage kind="organization" slug="acme-labs" />);
    await screen.findByRole('heading', { name: 'Acme Labs' });

    fireEvent.click(screen.getByRole('tab', { name: 'About' }));
    // The same facts also sit in the "At a glance" sidebar, so they appear twice.
    expect(screen.getAllByText('11-50 people')).toHaveLength(2);
    expect(screen.getAllByText('hello@acme.example')).toHaveLength(2);
  });

  it('asks the page owner to use their dashboard, without showing it here', async () => {
    fetchMock.mockReturnValueOnce(reply(200, page({ canManage: true })));
    render(<PublicOrgPage kind="organization" slug="acme-labs" />);

    expect(await screen.findByText('This is how everyone on IIHub sees your page.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open your dashboard' })).toHaveAttribute('href', '/org/landing');
    expect(screen.queryByRole('tab', { name: 'Dashboard' })).not.toBeInTheDocument();
  });

  it('asks a signed-out visitor to log in', async () => {
    fetchMock.mockReturnValueOnce(reply(401, { message: 'Authentication required' }));
    render(<PublicOrgPage kind="institution" slug="city-college" />);

    expect(await screen.findByRole('heading', { name: 'Sign in to view this page' })).toBeInTheDocument();
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/api\/pages\/institution\/city-college$/);
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
    expect(screen.getByRole('link', { name: 'Create an account' })).toHaveAttribute('href', '/signup');
  });

  it('says so when the page does not exist or is not approved', async () => {
    fetchMock.mockReturnValueOnce(reply(404, { message: 'Page not found.' }));
    render(<PublicOrgPage kind="organization" slug="nope" />);

    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to home' })).toHaveAttribute('href', '/');
  });
});
