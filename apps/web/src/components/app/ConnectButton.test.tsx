import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import ConnectButton from './ConnectButton';

const fetchRelationshipStatus = jest.fn();
const sendConnectionRequest = jest.fn();
const withdrawConnection = jest.fn();
const acceptConnection = jest.fn();
const declineConnection = jest.fn();
jest.mock('@/lib/api/network', () => ({
  fetchRelationshipStatus: (...a: unknown[]) => fetchRelationshipStatus(...a),
  sendConnectionRequest: (...a: unknown[]) => sendConnectionRequest(...a),
  withdrawConnection: (...a: unknown[]) => withdrawConnection(...a),
  WITHDRAW_COOLDOWN_DAYS: 15,
  acceptConnection: (...a: unknown[]) => acceptConnection(...a),
  declineConnection: (...a: unknown[]) => declineConnection(...a),
}));

describe('ConnectButton', () => {
  beforeEach(() => {
    [fetchRelationshipStatus, sendConnectionRequest, withdrawConnection, acceptConnection, declineConnection].forEach(
      (fn) => fn.mockReset(),
    );
  });

  it('draws nothing for yourself or for a person you blocked', async () => {
    fetchRelationshipStatus.mockResolvedValue({ state: 'self' });
    const { container, rerender } = render(<ConnectButton userId="u1" />);
    await waitFor(() => expect(fetchRelationshipStatus).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();

    fetchRelationshipStatus.mockResolvedValue({ state: 'blocked', id: 'c1' });
    rerender(<ConnectButton userId="u2" />);
    await waitFor(() => expect(fetchRelationshipStatus).toHaveBeenCalledWith('u2'));
    expect(container).toBeEmptyDOMElement();
  });

  it('connects, then offers Withdraw and shows Request sent', async () => {
    fetchRelationshipStatus.mockResolvedValue({ state: 'none' });
    sendConnectionRequest.mockResolvedValue({ id: 'c1', status: 'pending' });
    withdrawConnection.mockResolvedValue({});
    render(<ConnectButton userId="u1" />);

    await userEvent.click(await screen.findByRole('button', { name: 'Connect' }));
    expect(sendConnectionRequest).toHaveBeenCalledWith('u1');
    expect(await screen.findByText('Request sent')).toBeInTheDocument();

    // Withdraw sits in the More menu and always asks first.
    await userEvent.click(screen.getByRole('button', { name: 'More options for your request' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Withdraw request' }));
    expect(screen.getByRole('alertdialog', { name: 'Withdraw request' })).toHaveTextContent(/Withdraw request\?/);
    expect(withdrawConnection).not.toHaveBeenCalled();

    // "Keep request" changes nothing.
    await userEvent.click(screen.getByRole('button', { name: 'Keep request' }));
    expect(screen.getByText('Request sent')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'More options for your request' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Withdraw request' }));
    await userEvent.click(screen.getByRole('button', { name: 'Withdraw' }));
    expect(withdrawConnection).toHaveBeenCalledWith('c1');
    // Held back for 15 days: no Connect button, the date instead.
    expect(await screen.findByText(/Connect from/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Connect' })).toBeNull();
  });

  it('warns that a withdrawal holds the sender back for 15 days', async () => {
    fetchRelationshipStatus.mockResolvedValue({ state: 'outgoing', id: 'c1' });
    render(<ConnectButton userId="u1" name="Asha" />);
    await userEvent.click(await screen.findByRole('button', { name: 'More options for your request to Asha' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Withdraw request' }));
    expect(screen.getByRole('alertdialog', { name: 'Withdraw request' })).toHaveTextContent(/can't invite Asha again for 15 days/);
  });

  it('says from when a held-back sender may connect again', async () => {
    fetchRelationshipStatus.mockResolvedValue({ state: 'none', retryAfter: '2026-12-01T00:00:00.000Z' });
    render(<ConnectButton userId="u1" />);
    expect(await screen.findByText(/Connect from/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Connect' })).toBeNull();
  });

  it('lets the receiver accept and shows Connected', async () => {
    fetchRelationshipStatus.mockResolvedValue({ state: 'incoming', id: 'c9' });
    acceptConnection.mockResolvedValue({});
    render(<ConnectButton userId="u1" />);

    await userEvent.click(await screen.findByRole('button', { name: 'Accept' }));
    expect(acceptConnection).toHaveBeenCalledWith('c9');
    expect(await screen.findByText('Connected')).toBeInTheDocument();
  });

  it('shows the server message when a request is refused', async () => {
    fetchRelationshipStatus.mockResolvedValue({ state: 'none' });
    sendConnectionRequest.mockRejectedValue(new Error('You have sent the most invitations allowed this week.'));
    render(<ConnectButton userId="u1" />);

    await userEvent.click(await screen.findByRole('button', { name: 'Connect' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You have sent the most invitations allowed this week.',
    );
    expect(screen.getByRole('button', { name: 'Connect' })).toBeEnabled();
  });

  it('never shows the framework default text, only a plain sentence', async () => {
    fetchRelationshipStatus.mockResolvedValue({ state: 'none' });
    sendConnectionRequest.mockRejectedValue(new Error('Too many requests'));
    render(<ConnectButton userId="u1" />);

    await userEvent.click(await screen.findByRole('button', { name: 'Connect' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong. Please try again.');
  });
});
