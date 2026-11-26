import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ApiError } from '@/shared/api-client/client';

import ConnectButton from './ConnectButton';

const fetchRelationshipStatus = jest.fn();
const sendConnectionRequest = jest.fn();
const withdrawConnection = jest.fn();
const acceptConnection = jest.fn();
const declineConnection = jest.fn();
const removeConnection = jest.fn();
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
  fetchRelationshipStatus: (...a: unknown[]) => fetchRelationshipStatus(...a),
  sendConnectionRequest: (...a: unknown[]) => sendConnectionRequest(...a),
  withdrawConnection: (...a: unknown[]) => withdrawConnection(...a),
  WITHDRAW_COOLDOWN_DAYS: 7,
  acceptConnection: (...a: unknown[]) => acceptConnection(...a),
  declineConnection: (...a: unknown[]) => declineConnection(...a),
  removeConnection: (...a: unknown[]) => removeConnection(...a),
  fetchHowMetContext: (...a: unknown[]) => fetchHowMetContext(...a),
  HOW_MET_OTHER_MAX: 100,
}));

describe('ConnectButton', () => {
  beforeEach(() => {
    [fetchRelationshipStatus, sendConnectionRequest, withdrawConnection, acceptConnection, declineConnection, removeConnection, fetchHowMetContext].forEach(
      (fn) => fn.mockReset(),
    );
    // No "How do you know them?" step unless a test sets one.
    fetchHowMetContext.mockResolvedValue({ mode: 'none', options: [], recommended: null });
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

  it('asks how you know them first, with the best match picked, and sends the answer', async () => {
    fetchRelationshipStatus.mockResolvedValue({ state: 'none' });
    fetchHowMetContext.mockResolvedValue(matched);
    sendConnectionRequest.mockResolvedValue({ id: 'c1', status: 'pending' });
    render(<ConnectButton userId="u1" name="Priya Raman" />);

    await userEvent.click(await screen.findByRole('button', { name: 'Connect' }));
    expect(fetchHowMetContext).toHaveBeenCalledWith('u1');
    expect(sendConnectionRequest).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'How do you know Priya?' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Zoho/ })).toBeChecked();

    await userEvent.click(screen.getByRole('button', { name: 'Send request' }));
    expect(sendConnectionRequest).toHaveBeenCalledWith('u1', { kind: 'work', placeId: ZOHO, placeName: 'Zoho' });
    expect(await screen.findByText('Request sent')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'How do you know Priya?' })).toBeNull();
  });

  it('puts the extra choices from the page in its one More menu, never a second one', async () => {
    fetchRelationshipStatus.mockResolvedValue({ state: 'outgoing', id: 'c1' });
    const block = jest.fn();
    render(<ConnectButton userId="u1" name="Priya" menuItems={[{ label: 'Block', onSelect: block }]} />);

    await userEvent.click(await screen.findByRole('button', { name: 'More options for your request to Priya' }));
    expect(screen.getAllByRole('button', { name: /^More/ })).toHaveLength(1);
    expect(screen.getByRole('menuitem', { name: 'Withdraw request' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('menuitem', { name: 'Block' }));
    expect(block).toHaveBeenCalled();
  });

  it('connects, then offers Withdraw and shows Request sent', async () => {
    fetchRelationshipStatus.mockResolvedValue({ state: 'none' });
    sendConnectionRequest.mockResolvedValue({ id: 'c1', status: 'pending' });
    withdrawConnection.mockResolvedValue({});
    render(<ConnectButton userId="u1" />);

    await userEvent.click(await screen.findByRole('button', { name: 'Connect' }));
    expect(sendConnectionRequest).toHaveBeenCalledWith('u1', undefined);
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
    // Held back for 7 days: no Connect button, the date instead.
    expect(await screen.findByText(/Connect from/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Connect' })).toBeNull();
  });

  it('warns that a withdrawal holds the sender back for 7 days', async () => {
    fetchRelationshipStatus.mockResolvedValue({ state: 'outgoing', id: 'c1' });
    render(<ConnectButton userId="u1" name="Asha" />);
    await userEvent.click(await screen.findByRole('button', { name: 'More options for your request to Asha' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Withdraw request' }));
    expect(screen.getByRole('alertdialog', { name: 'Withdraw request' })).toHaveTextContent(/can't invite Asha again for 7 days/);
  });

  it('says from when a held-back sender may connect again', async () => {
    fetchRelationshipStatus.mockResolvedValue({ state: 'none', retryAfter: '2026-12-01T00:00:00.000Z' });
    render(<ConnectButton userId="u1" />);
    expect(await screen.findByText(/Connect from/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Connect' })).toBeNull();
  });

  it('draws the connected-only action beside Connected', async () => {
    fetchRelationshipStatus.mockResolvedValue({ state: 'connected', id: 'c1' });
    render(
      <ConnectButton userId="u1" name="Priya" removeOnClick connectedAction={<button type="button">Message Priya</button>} />,
    );
    expect(await screen.findByRole('button', { name: 'Message Priya' })).toBeInTheDocument();
  });

  it('lets the receiver accept and shows Connected', async () => {
    fetchRelationshipStatus.mockResolvedValue({ state: 'incoming', id: 'c9' });
    acceptConnection.mockResolvedValue({});
    render(<ConnectButton userId="u1" />);

    await userEvent.click(await screen.findByRole('button', { name: 'Accept' }));
    expect(acceptConnection).toHaveBeenCalledWith('c9');
    expect(await screen.findByText('Connected')).toBeInTheDocument();
  });

  it('removes directly from Connected on a feed card, with no extra three-dot menu', async () => {
    fetchRelationshipStatus.mockResolvedValue({ state: 'connected', id: 'c1' });
    removeConnection.mockResolvedValue(undefined);
    render(<ConnectButton userId="u1" name="Priya" removeOnClick />);

    await userEvent.click(await screen.findByRole('button', { name: /Connected/ }));
    expect(await screen.findByRole('alertdialog', { name: 'Remove connection' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /More options for your connection/ })).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(removeConnection).toHaveBeenCalledWith('u1');
    expect(await screen.findByRole('button', { name: 'Connect' })).toBeInTheDocument();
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

  it('treats a duplicate request as the state it is, with no error beside it', async () => {
    // The API answers 409 when the request is already there. The status read
    // afterwards says "outgoing", so the pill is the whole answer - the raw
    // status line must never be printed next to it.
    fetchRelationshipStatus.mockResolvedValueOnce({ state: 'none' });
    fetchRelationshipStatus.mockResolvedValue({ state: 'outgoing', id: 'c1' });
    sendConnectionRequest.mockRejectedValue(
      new ApiError('API responded with 409 for https://api-staging.i2hub.in/api/relationships/request/u2', {
        status: 409,
      }),
    );
    render(<ConnectButton userId="u1" />);

    await userEvent.click(await screen.findByRole('button', { name: 'Connect' }));
    expect(await screen.findByText('Request sent')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
