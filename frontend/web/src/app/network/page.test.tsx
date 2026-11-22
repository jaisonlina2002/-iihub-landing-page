import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import NetworkPage from './page';

const fetchConnections = jest.fn();
const fetchPending = jest.fn();
const fetchFollowing = jest.fn();
const acceptConnection = jest.fn();
const unfollowOrg = jest.fn();
const fetchSuggestions = jest.fn();
const fetchBlocked = jest.fn();
const blockPerson = jest.fn();
const unblockPerson = jest.fn();
const sendConnectionRequest = jest.fn();
const fetchHowMetContext = jest.fn();
const ZOHO = '11111111-1111-4111-8111-111111111111';
const matched = {
  mode: 'matched',
  recommended: 'work:zoho',
  options: [
    { key: 'work:zoho', kind: 'work', placeId: ZOHO, placeName: 'Zoho', shared: true, together: '2022–2023', years: '2021–2023' },
    { key: 'i2hub', kind: 'i2hub', placeId: null, placeName: null, shared: false, together: null, years: null },
    { key: 'other', kind: 'other', placeId: null, placeName: null, shared: false, together: null, years: null },
  ],
};
jest.mock('@/features/relationship/api/network', () => ({
  fetchConnections: (...a: unknown[]) => fetchConnections(...a),
  fetchPending: (...a: unknown[]) => fetchPending(...a),
  fetchFollowing: (...a: unknown[]) => fetchFollowing(...a),
  acceptConnection: (...a: unknown[]) => acceptConnection(...a),
  declineConnection: jest.fn(),
  withdrawConnection: jest.fn(),
  WITHDRAW_COOLDOWN_DAYS: 7,
  unfollowOrg: (...a: unknown[]) => unfollowOrg(...a),
  fetchSuggestions: (...a: unknown[]) => fetchSuggestions(...a),
  fetchBlocked: (...a: unknown[]) => fetchBlocked(...a),
  blockPerson: (...a: unknown[]) => blockPerson(...a),
  unblockPerson: (...a: unknown[]) => unblockPerson(...a),
  sendConnectionRequest: (...a: unknown[]) => sendConnectionRequest(...a),
  fetchHowMetContext: (...a: unknown[]) => fetchHowMetContext(...a),
  removeConnection: jest.fn(),
  HOW_MET_OTHER_MAX: 100,
}));
jest.mock('@/shared/layout/AppShell', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

const person = (n: number) => ({ id: `u${n}`, fullName: `Person ${n}`, username: `p${n}`, avatarUrl: null, location: 'Chennai' });

describe('My network page', () => {
  beforeEach(() => {
    [fetchConnections, fetchPending, fetchFollowing, acceptConnection, unfollowOrg, fetchSuggestions, fetchBlocked, blockPerson, unblockPerson, sendConnectionRequest, fetchHowMetContext].forEach((fn) => fn.mockReset());
    fetchSuggestions.mockResolvedValue({ items: [] });
    fetchBlocked.mockResolvedValue({ items: [], nextCursor: null });
    fetchConnections.mockResolvedValue({ items: [], nextCursor: null });
    fetchPending.mockResolvedValue({ items: [], nextCursor: null });
    fetchFollowing.mockResolvedValue({ items: [], nextCursor: null });
  });

  it('shows people-row skeletons while a list loads, then the rows', async () => {
    let answer!: (value: unknown) => void;
    fetchConnections.mockReturnValue(new Promise((r) => (answer = r)));
    render(<NetworkPage />);

    const skeleton = screen.getByTestId('list-skeleton');
    expect(skeleton).toHaveAttribute('aria-busy', 'true');
    expect(skeleton).toHaveTextContent('Loading your connections…');
    expect(screen.getAllByTestId('skeleton-row').length).toBeGreaterThan(0);

    answer({ items: [{ id: 'c1', since: '', user: person(1) }], nextCursor: null });
    await waitFor(() => expect(screen.queryByTestId('list-skeleton')).toBeNull());
  });

  it('lists connections and loads the next page with the cursor', async () => {
    fetchConnections
      .mockResolvedValueOnce({ items: [{ id: 'c1', since: '', user: person(1) }], nextCursor: 'CUR' })
      .mockResolvedValueOnce({ items: [{ id: 'c2', since: '', user: person(2) }], nextCursor: null });
    render(<NetworkPage />);

    expect(await screen.findByText('Person 1')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(fetchConnections).toHaveBeenLastCalledWith('CUR');
    expect(await screen.findByText('Person 2')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  });

  it('accepts a received request and removes it from the list', async () => {
    fetchPending.mockImplementation((direction: string) =>
      Promise.resolve(
        direction === 'incoming'
          ? { items: [{ id: 'r1', requestedAt: '', user: person(3), howMet: { kind: 'work', placeName: 'Zoho', other: null, check: 'match' } }], nextCursor: null }
          : { items: [], nextCursor: null },
      ),
    );
    acceptConnection.mockResolvedValue({});
    render(<NetworkPage />);

    await userEvent.click(screen.getByRole('tab', { name: 'Requests' }));
    // How they know you, checked against your own profile.
    expect(await screen.findByText('Worked together at Zoho')).toBeInTheDocument();
    expect(screen.getByText('On your profile too')).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: 'Accept' }));
    expect(acceptConnection).toHaveBeenCalledWith('r1');
    await waitFor(() => expect(screen.queryByText('Person 3')).not.toBeInTheDocument());
  });

  it('shows followed organisations and unfollows one', async () => {
    fetchFollowing.mockResolvedValue({
      items: [{ id: 'f1', since: '', org: { id: 'o1', name: 'Acme Labs', slug: null, logoUrl: null, tagline: 'We build' } }],
      nextCursor: null,
    });
    unfollowOrg.mockResolvedValue({});
    render(<NetworkPage />);

    await userEvent.click(screen.getByRole('tab', { name: 'Following' }));
    expect(await screen.findByText('Acme Labs')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Unfollow' }));
    expect(unfollowOrg).toHaveBeenCalledWith('o1');
    await waitFor(() => expect(screen.queryByText('Acme Labs')).not.toBeInTheDocument());
  });

  it('blocks a connection in two steps and takes them off the list', async () => {
    fetchConnections.mockResolvedValue({ items: [{ id: 'c1', since: '', user: person(1) }], nextCursor: null });
    blockPerson.mockResolvedValue({});
    render(<NetworkPage />);

    // Block lives in the person's More menu, and asks first.
    await userEvent.click(await screen.findByRole('button', { name: 'More actions for Person 1' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Block' }));
    expect(blockPerson).not.toHaveBeenCalled(); // choosing Block only asks
    expect(screen.getByRole('alertdialog', { name: 'Block Person 1' })).toHaveTextContent(/won't be able to see your profile/);
    await userEvent.click(screen.getByRole('button', { name: 'Confirm block' }));

    expect(blockPerson).toHaveBeenCalledWith('u1');
    await waitFor(() => expect(screen.queryByText('Person 1')).not.toBeInTheDocument());
  });

  it('shows people you may know with why, and sends a request from the row', async () => {
    fetchSuggestions.mockResolvedValue({
      items: [{ user: person(7), reasons: ['school', 'mutual'] }],
    });
    sendConnectionRequest.mockResolvedValue({ id: 'r1', status: 'pending' });
    render(<NetworkPage />);

    await userEvent.click(screen.getByRole('tab', { name: 'People you may know' }));
    expect(await screen.findByText('Person 7')).toBeInTheDocument();
    expect(screen.getByText('Same college or school \u00b7 Mutual connections')).toBeInTheDocument();

    fetchHowMetContext.mockResolvedValue(matched);
    await userEvent.click(screen.getByRole('button', { name: 'Connect' }));
    // "How do you know them?" first; Met on I2HUB is a tap away.
    expect(await screen.findByRole('heading', { name: 'How do you know Person?' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: /Met on I2HUB/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Send request' }));
    expect(sendConnectionRequest).toHaveBeenCalledWith('u7', { kind: 'i2hub' });
    expect(await screen.findByText('Request sent')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Connect' })).not.toBeInTheDocument();
  });

  it('explains an empty suggestions list: no date of birth, or under 18', async () => {
    fetchSuggestions.mockResolvedValueOnce({ items: [], reason: 'no_dob' });
    const { unmount } = render(<NetworkPage />);
    await userEvent.click(screen.getByRole('tab', { name: 'People you may know' }));
    expect(await screen.findByText(/Add your date of birth to see people you may know/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add it in Settings' })).toHaveAttribute('href', '/settings#account-details');
    unmount();

    fetchSuggestions.mockResolvedValueOnce({ items: [], reason: 'age' });
    render(<NetworkPage />);
    await userEvent.click(screen.getByRole('tab', { name: 'People you may know' }));
    expect(await screen.findByText(/not available for accounts under 18/)).toBeInTheDocument();
  });

  it('lists blocked people and unblocks one', async () => {
    fetchBlocked.mockResolvedValue({ items: [{ id: 'b1', since: '', user: person(9) }], nextCursor: null });
    unblockPerson.mockResolvedValue({});
    render(<NetworkPage />);

    await userEvent.click(screen.getByRole('tab', { name: 'Blocked' }));
    expect(await screen.findByText('Person 9')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Unblock' }));

    expect(unblockPerson).toHaveBeenCalledWith('u9');
    await waitFor(() => expect(screen.queryByText('Person 9')).not.toBeInTheDocument());
  });

  it("moves between tabs with the arrow keys, Home and End, and names each row's buttons after the person", async () => {
    fetchConnections.mockResolvedValue({ items: [{ id: 'c1', since: '', user: person(1) }], nextCursor: null });
    render(<NetworkPage />);

    const first = screen.getByRole('tab', { name: 'Connections' });
    expect(first).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('tab', { name: 'Requests' })).toHaveAttribute('tabindex', '-1');
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', first.id);
    expect(await screen.findByRole('group', { name: 'Person 1' })).toContainElement(screen.getByRole('button', { name: 'More actions for Person 1' }));

    first.focus();
    await userEvent.keyboard('{ArrowRight}');
    const requests = screen.getByRole('tab', { name: 'Requests' });
    expect(requests).toHaveAttribute('aria-selected', 'true');
    expect(requests).toHaveFocus();
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(screen.getByRole('tab', { name: 'Blocked' })).toHaveFocus();
    await userEvent.keyboard('{Home}');
    expect(first).toHaveFocus();
    await userEvent.keyboard('{End}');
    expect(screen.getByRole('tab', { name: 'Blocked' })).toHaveAttribute('aria-selected', 'true');
  });
  it('asks before withdrawing a sent request, and names the 15-day wait', async () => {
    const withdrawConnection = jest.requireMock('@/features/relationship/api/network').withdrawConnection as jest.Mock;
    fetchPending.mockImplementation((direction: string) =>
      Promise.resolve(
        direction === 'outgoing'
          ? { items: [{ id: 'r9', requestedAt: '', user: person(5) }], nextCursor: null }
          : { items: [], nextCursor: null },
      ),
    );
    withdrawConnection.mockResolvedValue({});
    render(<NetworkPage />);

    await userEvent.click(screen.getByRole('tab', { name: 'Requests' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Withdraw' }));
    expect(withdrawConnection).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog', { name: 'Withdraw request to Person 5' })).toHaveTextContent(/for 7 days/);

    await userEvent.click(screen.getByRole('button', { name: 'Keep request' }));
    expect(screen.getByText('Person 5')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Withdraw' }));
    const dialog = screen.getByRole('alertdialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Withdraw' }));
    expect(withdrawConnection).toHaveBeenCalledWith('r9');
    await waitFor(() => expect(screen.queryByText('Person 5')).not.toBeInTheDocument());
  });
});
