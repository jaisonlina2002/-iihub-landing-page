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

    await userEvent.click(screen.getByRole('button', { name: 'Withdraw' }));
    expect(withdrawConnection).toHaveBeenCalledWith('c1');
    expect(await screen.findByRole('button', { name: 'Connect' })).toBeInTheDocument();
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
    sendConnectionRequest.mockRejectedValue(new Error('Too many requests'));
    render(<ConnectButton userId="u1" />);

    await userEvent.click(await screen.findByRole('button', { name: 'Connect' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many requests');
    expect(screen.getByRole('button', { name: 'Connect' })).toBeEnabled();
  });
});
