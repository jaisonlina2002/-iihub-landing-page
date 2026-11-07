import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import NetworkPage from './page';

const fetchConnections = jest.fn();
const fetchPending = jest.fn();
const fetchFollowing = jest.fn();
const acceptConnection = jest.fn();
const unfollowOrg = jest.fn();
jest.mock('@/lib/api/network', () => ({
  fetchConnections: (...a: unknown[]) => fetchConnections(...a),
  fetchPending: (...a: unknown[]) => fetchPending(...a),
  fetchFollowing: (...a: unknown[]) => fetchFollowing(...a),
  acceptConnection: (...a: unknown[]) => acceptConnection(...a),
  declineConnection: jest.fn(),
  withdrawConnection: jest.fn(),
  unfollowOrg: (...a: unknown[]) => unfollowOrg(...a),
}));
jest.mock('@/components/app/AppShell', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

const person = (n: number) => ({ id: `u${n}`, fullName: `Person ${n}`, username: `p${n}`, avatarUrl: null, location: 'Chennai' });

describe('My network page', () => {
  beforeEach(() => {
    [fetchConnections, fetchPending, fetchFollowing, acceptConnection, unfollowOrg].forEach((fn) => fn.mockReset());
    fetchConnections.mockResolvedValue({ items: [], nextCursor: null });
    fetchPending.mockResolvedValue({ items: [], nextCursor: null });
    fetchFollowing.mockResolvedValue({ items: [], nextCursor: null });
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
          ? { items: [{ id: 'r1', requestedAt: '', user: person(3) }], nextCursor: null }
          : { items: [], nextCursor: null },
      ),
    );
    acceptConnection.mockResolvedValue({});
    render(<NetworkPage />);

    await userEvent.click(screen.getByRole('tab', { name: 'Requests' }));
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
});
