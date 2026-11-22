import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import FollowButton from './FollowButton';

const fetchFollowStatus = jest.fn();
const followOrg = jest.fn();
const unfollowOrg = jest.fn();
jest.mock('@/features/relationship/api/network', () => ({
  fetchFollowStatus: (...a: unknown[]) => fetchFollowStatus(...a),
  followOrg: (...a: unknown[]) => followOrg(...a),
  unfollowOrg: (...a: unknown[]) => unfollowOrg(...a),
}));

describe('FollowButton', () => {
  beforeEach(() => [fetchFollowStatus, followOrg, unfollowOrg].forEach((fn) => fn.mockReset()));

  it('draws nothing until it is known, and nothing for an account that cannot follow', async () => {
    fetchFollowStatus.mockResolvedValue({ following: false, canFollow: false });
    const { container } = render(<FollowButton orgId="o1" />);
    expect(container).toBeEmptyDOMElement();
    await waitFor(() => expect(fetchFollowStatus).toHaveBeenCalledWith('o1'));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(container).toBeEmptyDOMElement();
  });

  it('follows, then shows Following, then unfollows', async () => {
    fetchFollowStatus.mockResolvedValue({ following: false, canFollow: true });
    followOrg.mockResolvedValue({});
    unfollowOrg.mockResolvedValue({});
    render(<FollowButton orgId="o1" />);

    await userEvent.click(await screen.findByRole('button', { name: 'Follow' }));
    expect(followOrg).toHaveBeenCalledWith('o1');
    const following = await screen.findByRole('button', { name: 'Following' });
    expect(following).toHaveAttribute('aria-pressed', 'true');

    await userEvent.click(following);
    expect(unfollowOrg).toHaveBeenCalledWith('o1');
    expect(await screen.findByRole('button', { name: 'Follow' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('starts as Following when the person already follows', async () => {
    fetchFollowStatus.mockResolvedValue({ following: true, canFollow: true });
    render(<FollowButton orgId="o1" />);
    expect(await screen.findByRole('button', { name: 'Following' })).toBeInTheDocument();
  });

  it('keeps the state and shows the message when the request fails', async () => {
    fetchFollowStatus.mockResolvedValue({ following: false, canFollow: true });
    followOrg.mockRejectedValue(new Error('Only individual accounts can follow organisations'));
    render(<FollowButton orgId="o1" />);

    await userEvent.click(await screen.findByRole('button', { name: 'Follow' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Only individual accounts');
    expect(screen.getByRole('button', { name: 'Follow' })).toBeEnabled();
  });
});
