import { act, render, screen, waitFor } from '@testing-library/react';
import WalletPage from './page';

jest.mock('next/navigation', () => ({
  usePathname: () => '/wallet',
  useRouter: () => ({ push: jest.fn() }),
}));

jest.mock('@/shared/api-client/client', () => ({
  ApiError: class extends Error {
    readonly status?: number;
    constructor(message: string, options: { status?: number } = {}) {
      super(message);
      this.status = options.status;
    }
  },
  apiClient: { get: jest.fn() },
}));

jest.mock('@/features/notification/api/notifications', () => ({
  fetchNotifications: jest.fn().mockResolvedValue({
    items: [],
    total: 0,
    page: 1,
    limit: 20,
    unreadCount: 0,
  }),
  fetchUnreadCount: jest.fn().mockResolvedValue(0),
  markNotificationRead: jest.fn(),
  markAllNotificationsRead: jest.fn(),
  fetchNotificationPreferences: jest.fn(),
  updateNotificationPreferences: jest.fn(),
}));

// The bar's Messages button reads its own unread count; it must not take the
// wallet's queued apiClient.get answers.
jest.mock('@/features/messaging/api/messaging', () => ({
  fetchUnread: jest.fn().mockResolvedValue(0),
  fetchInbox: jest.fn().mockResolvedValue({ items: [], nextCursor: null }),
}));
jest.mock('@/features/messaging/hooks/useChatSocket', () => ({ useChatSocket: () => undefined }));
jest.mock('@/features/notification/useNotificationsSocket', () => ({
  useNotificationsSocket: () => undefined,
}));

import { apiClient, ApiError } from '@/shared/api-client/client';

/**
 * The wallet is read-only (M2-5-PST-04B): these tests prove what each state
 * renders — balance card, history with worded labels, load more, empty,
 * expired session, unreachable API — and that nothing on the page can change
 * the balance. The client module behind the page has its own tests
 * (src/lib/api/wallet.test.ts).
 */

const get = apiClient.get as jest.Mock;

const entry = (overrides: Record<string, unknown> = {}) => ({
  id: 'e1',
  amount: -1,
  reason: 'publish',
  postId: 'p1',
  postTitle: 'My project',
  createdAt: '2026-01-02T00:00:00.000Z',
  ...overrides,
});

/** One full first page: API caps at 50 rows; this screen asks for 20. */
const page = (overrides: Record<string, unknown> = {}): Record<string, unknown> => {
  const rows: Record<string, unknown>[] = [
    entry(),
    entry({ id: 'e2', amount: 3, reason: 'dev_seed', postId: null, postTitle: null, createdAt: '2026-01-01T00:00:00.000Z' }),
  ];
  for (let i = 0; i < 18; i++) {
    rows.push({
      id: `f${i}`,
      amount: 1,
      reason: 'dev_seed',
      postId: null,
      postTitle: null,
      createdAt: new Date(Date.UTC(2025, 11, 1, 0, 0, 30 - i)).toISOString(),
    });
  }
  return {
    accountType: 'individual',
    balance: 2,
    total: 25,
    entries: rows,
    ...overrides,
  };
};

describe('Wallet page', () => {
  beforeEach(() => {
    get.mockReset();
  });

  it('shows whose balance it is, the labels and the signed amounts', async () => {
    get.mockResolvedValueOnce({ data: page() });
    render(<WalletPage />);

    expect(await screen.findByText('Individual balance')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Wallet' })).toBeInTheDocument();
    expect(screen.getByLabelText('Balance 2 credits')).toBeInTheDocument();
    expect(screen.getByText('Published a post: My project')).toBeInTheDocument();
    expect(screen.getAllByText('Credits added').length).toBeGreaterThan(0);
    expect(screen.getAllByText('-1').length).toBeGreaterThan(0);
    expect(screen.getAllByText('+3').length).toBeGreaterThan(0);

    // Read-only: no control on the page can raise the balance.
    expect(screen.queryByRole('button', { name: /add|top up|buy/i })).not.toBeInTheDocument();
  });

  it('says top-up is coming soon, with the ask-the-team route for test credits', async () => {
    get.mockResolvedValueOnce({ data: page() });
    render(<WalletPage />);

    expect(
      await screen.findByText(/Online top-up is coming soon\. To get credits for testing, ask your team/),
    ).toBeInTheDocument();
  });

  it('loads more entries with an offset 20 call', async () => {
    get.mockResolvedValueOnce({ data: page() });
    render(<WalletPage />);

    await screen.findByText('Published a post: My project');

    get.mockResolvedValueOnce({
      data: page({
        entries: [
          { id: 'g1', amount: 1, reason: 'dev_seed', postId: null, postTitle: null, createdAt: '2025-11-01T00:00:00.000Z' },
        ],
      }),
    });
    await act(async () => {
      (screen.getByTestId('wallet-load-more') as HTMLButtonElement).click();
    });
    await waitFor(() => expect(get.mock.calls[1]?.[0]).toBe('/api/posts/credits/history?limit=20&offset=20'));
    // The new page joins the list rather than replacing it: 20 rows + 1 new.
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(21));
    expect(screen.getByText('Published a post: My project')).toBeInTheDocument();
  });

  it('hides load more once every entry is already listed', async () => {
    get.mockResolvedValueOnce({ data: page({ total: 2 }) });
    render(<WalletPage />);

    await screen.findByText('Published a post: My project');
    await waitFor(() => expect(screen.queryByTestId('wallet-load-more')).not.toBeInTheDocument());
  });

  it('shows an empty history for a brand-new account', async () => {
    get.mockResolvedValueOnce({ data: { accountType: 'individual', balance: 0, total: 0, entries: [] } });
    render(<WalletPage />);

    await screen.findByTestId('wallet-empty');
  });

  it('refuses to show anything when the answer does not match the contract', async () => {
    get.mockResolvedValueOnce({ data: { balance: -3 } });
    render(<WalletPage />);

    expect(await screen.findByText(/answered without the information it should carry/)).toBeInTheDocument();
  });

  it('asks to sign in again when the session has ended', async () => {
    get.mockRejectedValueOnce(new ApiError('no session', { status: 401 }));
    render(<WalletPage />);

    await screen.findByText(/Your session has ended/);
    expect(screen.getByRole('link', { name: 'Sign in again' })).toHaveAttribute('href', '/login');
  });

  it('says "unreachable" when the API cannot be reached and offers Try again', async () => {
    get.mockRejectedValueOnce(new Error('Network Error'));
    render(<WalletPage />);

    expect(await screen.findByTestId('wallet-error')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('shows the balance-card and history skeleton while the wallet loads', async () => {
    get.mockReturnValue(new Promise(() => undefined));
    render(<WalletPage />);

    const skeleton = screen.getByTestId('wallet-skeleton');
    expect(skeleton).toHaveAttribute('aria-busy', 'true');
    expect(skeleton).toHaveTextContent('Loading your wallet…');
    expect(screen.queryByText('Loading…')).toBeNull();
  });

  it('shows the skeleton again while Try again reads the wallet', async () => {
    get.mockRejectedValueOnce(new Error('Network Error'));
    render(<WalletPage />);
    await screen.findByTestId('wallet-error');

    get.mockReturnValue(new Promise(() => undefined));
    act(() => screen.getByRole('button', { name: 'Try again' }).click());
    expect(screen.getByTestId('wallet-skeleton')).toBeInTheDocument();
    expect(screen.queryByTestId('wallet-error')).toBeNull();
  });

  it('names the organisation side for an org account', async () => {
    get.mockResolvedValueOnce({ data: page({ accountType: 'organization' }) });
    render(<WalletPage />);

    expect(await screen.findByText('Organization balance')).toBeInTheDocument();
  });
});
