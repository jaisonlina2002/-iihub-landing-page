import { render, screen, waitFor, within } from '@testing-library/react';

import { ApiError, apiClient } from '@/shared/api-client/client';

import OrgSessionProvider, { OrgSessionContext, useOrgSession } from './org-session';
import OrgWorkspace from './OrgWorkspace';

let mockPath = '/org/dashboard';
const mockReplace = jest.fn();

jest.mock('next/navigation', () => ({
  usePathname: () => mockPath,
  useRouter: () => ({ replace: mockReplace }),
}));

jest.mock('@/shared/api-client/client', () => {
  const actual = jest.requireActual('@/shared/api-client/client');
  return { ...actual, apiClient: { get: jest.fn() } };
});

const mockedGet = apiClient.get as jest.Mock;

/** What the guard decided, as text the tests can wait for. */
function Probe() {
  const { status, kind } = useOrgSession();
  return <p data-testid="session">{`${status}:${kind ?? 'none'}`}</p>;
}

const renderGuard = () =>
  render(
    <OrgSessionProvider>
      <Probe />
      <p>page content</p>
    </OrgSessionProvider>,
  );

describe('OrgSessionProvider', () => {
  beforeEach(() => {
    mockPath = '/org/dashboard';
    mockReplace.mockReset();
    mockedGet.mockReset();
    window.history.replaceState({}, '', '/');
  });

  it('renders its children while the session is still being read', () => {
    mockedGet.mockReturnValue(new Promise(() => {}));
    renderGuard();

    expect(screen.getByTestId('session')).toHaveTextContent('loading:none');
    expect(screen.getByText('page content')).toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('sends a signed-out visitor to the organisation door', async () => {
    mockedGet.mockRejectedValue(new ApiError('Sign in required', { status: 401 }));
    renderGuard();

    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith('/org/login?error=session_expired'),
    );
  });

  it('sends a signed-in individual back to their own feed', async () => {
    mockedGet.mockResolvedValue({ data: { accountType: 'individual' } });
    renderGuard();

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/feed'));
  });

  it('lets an organisation through and publishes its kind', async () => {
    mockedGet.mockResolvedValue({ data: { accountType: 'organization' } });
    renderGuard();

    await waitFor(() => expect(screen.getByTestId('session')).toHaveTextContent('ready:organization'));
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('does not bounce a session whose user row is gone (no accountType)', async () => {
    mockedGet.mockResolvedValue({ data: { userId: 'u1', sessionId: 's1' } });
    renderGuard();

    await waitFor(() => expect(screen.getByTestId('session')).toHaveTextContent('ready:none'));
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('leaves the pages that own their signed-out states alone', () => {
    mockPath = '/org/signup';
    mockedGet.mockRejectedValue(new ApiError('Sign in required', { status: 401 }));
    renderGuard();

    expect(mockedGet).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(screen.getByTestId('session')).toHaveTextContent('loading:none');
  });

  it('does not redirect in the dev design preview, even signed out', async () => {
    window.history.replaceState({}, '', '/org/dashboard?preview=1');
    mockedGet.mockRejectedValue(new ApiError('Sign in required', { status: 401 }));
    renderGuard();

    await waitFor(() => expect(screen.getByTestId('session')).toHaveTextContent('unauthenticated:none'));
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('never redirects when the session cannot be read at all', async () => {
    mockedGet.mockRejectedValue(new Error('network down'));
    renderGuard();

    await waitFor(() => expect(screen.getByTestId('session')).toHaveTextContent('unreachable:none'));
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('renders an institution sidebar from the published kind', () => {
    render(
      <OrgSessionContext.Provider value={{ status: 'ready', kind: 'institution' }}>
        <OrgWorkspace>content</OrgWorkspace>
      </OrgSessionContext.Provider>,
    );

    const sidebar = screen.getByRole('navigation', { name: 'Organisation dashboard' });
    expect(within(sidebar).getByRole('button', { name: /Students/ })).toBeInTheDocument();
    expect(within(sidebar).getByRole('button', { name: /Opportunities/ })).toBeInTheDocument();
    expect(within(sidebar).getByRole('link', { name: 'Institution profile' })).toBeInTheDocument();
    expect(within(sidebar).getByText('Departments & courses')).toBeInTheDocument();
    expect(screen.getByText('content')).toBeInTheDocument();
  });
});
