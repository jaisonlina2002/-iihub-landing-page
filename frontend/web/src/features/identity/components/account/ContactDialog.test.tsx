import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { AccountError, sendContactCode, verifyContact } from '@/features/identity/api/account';

import ContactDialog from './ContactDialog';

jest.mock('@/features/identity/api/account', () => ({
  ...jest.requireActual('@/features/identity/api/account'),
  sendContactCode: jest.fn(),
  verifyContact: jest.fn(),
}));

const sendMock = sendContactCode as jest.Mock;
const verifyMock = verifyContact as jest.Mock;

describe('ContactDialog', () => {
  beforeEach(() => {
    sendMock.mockReset();
    verifyMock.mockReset();
  });

  it('verifies the current mobile: sends a code to the saved number, then confirms it', async () => {
    sendMock.mockResolvedValue({ channel: 'phone', mode: 'verify', sentTo: '+91 ••••••3210' });
    verifyMock.mockResolvedValue({ phoneVerified: true });
    const updated = jest.fn();
    window.addEventListener('iihub:account-updated', updated);
    render(<ContactDialog channel="phone" mode="verify" current="+919876543210" onClose={jest.fn()} />);

    expect(screen.getByRole('dialog', { name: 'Verify your mobile number' })).toBeInTheDocument();
    expect(screen.getByText(/\+91 ••••••3210/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    await waitFor(() => expect(sendMock).toHaveBeenCalledWith('phone', undefined, undefined));

    fireEvent.change(await screen.findByLabelText('Verification code'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify' }));

    await waitFor(() => expect(verifyMock).toHaveBeenCalledWith('phone', '123456'));
    expect(await screen.findByRole('status')).toHaveTextContent('Your mobile number is verified.');
    expect(updated).toHaveBeenCalled();
    window.removeEventListener('iihub:account-updated', updated);
  });

  it('changes the email: needs a valid address and the password before anything is sent', async () => {
    sendMock.mockResolvedValue({ channel: 'email', mode: 'change', sentTo: 'n***@example.in' });
    render(<ContactDialog channel="email" mode="change" current="asha@example.in" onClose={jest.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(sendMock).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('New email'), { target: { value: 'new@example.in' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/password/i);
    expect(sendMock).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Your password'), { target: { value: 'Current@12345' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    await waitFor(() => expect(sendMock).toHaveBeenCalledWith('email', 'new@example.in', 'Current@12345'));
    expect(await screen.findByLabelText('Verification code')).toBeInTheDocument();
    expect(screen.getByText('n***@example.in')).toBeInTheDocument();
  });

  it('rejects a number that is not a mobile number before calling the server', async () => {
    render(<ContactDialog channel="phone" mode="change" current="" onClose={jest.fn()} />);
    fireEvent.change(screen.getByLabelText('New mobile number'), { target: { value: '12345' } });
    fireEvent.change(screen.getByLabelText('Your password'), { target: { value: 'Current@12345' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/10-digit mobile/);
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("shows the server's message and stays on the code step when the code is wrong", async () => {
    sendMock.mockResolvedValue({ channel: 'phone', mode: 'verify', sentTo: '+91 ••••••3210' });
    verifyMock.mockRejectedValue(new AccountError('Invalid verification code', 401));
    render(<ContactDialog channel="phone" mode="verify" current="+919876543210" onClose={jest.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    fireEvent.change(await screen.findByLabelText('Verification code'), { target: { value: '000000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid verification code');
    expect(screen.getByLabelText('Verification code')).toBeInTheDocument();
  });

  it('shows why a change was refused, such as a wrong password', async () => {
    sendMock.mockRejectedValue(new AccountError('The password is incorrect.', 403));
    render(<ContactDialog channel="email" mode="change" current="asha@example.in" onClose={jest.fn()} />);
    fireEvent.change(screen.getByLabelText('New email'), { target: { value: 'new@example.in' } });
    fireEvent.change(screen.getByLabelText('Your password'), { target: { value: 'nope' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('The password is incorrect.');
  });
});
