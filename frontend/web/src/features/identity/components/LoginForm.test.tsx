import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import LoginForm from './LoginForm';

const push = jest.fn();
const replace = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace }),
}));

const loginUser = jest.fn();
jest.mock('@/features/identity/api/auth', () => ({
  loginUser: (...args: unknown[]) => loginUser(...args),
}));

const EMAIL = 'asha@example.in';
const PASSWORD = 'Valid@12345';

async function signIn(tickRemember: boolean, identifier = EMAIL) {
  render(<LoginForm />);
  // Set the values directly: typing key by key is slow enough to hit Jest's
  // 5 s limit on a busy machine and proves nothing about this form.
  fireEvent.change(screen.getByLabelText(/email or username/i), { target: { value: identifier } });
  fireEvent.change(screen.getByLabelText(/^password/i), { target: { value: PASSWORD } });
  if (tickRemember) {
    fireEvent.click(screen.getByLabelText(/^remember me$/i));
  }
  fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));
}

describe('Member sign-in form', () => {
  beforeEach(() => {
    push.mockReset();
    replace.mockReset();
    loginUser.mockReset();
  });

  it('goes to the code screen after the password, carrying the ticked box', async () => {
    loginUser.mockResolvedValueOnce({ otpSent: true, message: '' });
    await signIn(true);

    await waitFor(() =>
      expect(push).toHaveBeenCalledWith(`/otp?identifier=${encodeURIComponent(EMAIL)}&from=login&remember=1`),
    );
    expect(loginUser).toHaveBeenCalledWith({ identifier: EMAIL, password: PASSWORD, rememberMe: true });
  });

  it('sends a username as the identifier and carries the account email to the code screen', async () => {
    // The code is stored under the account's email, so the screen that asks
    // for it must carry that email even though the person typed a username.
    loginUser.mockResolvedValueOnce({
      otpSent: true,
      user: { email: EMAIL, username: 'asha', accountRole: ['student'] },
      message: '',
    });
    render(<LoginForm />);
    fireEvent.change(screen.getByLabelText(/email or username/i), { target: { value: 'asha' } });
    fireEvent.change(screen.getByLabelText(/^password/i), { target: { value: PASSWORD } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));

    await waitFor(() =>
      expect(push).toHaveBeenCalledWith(`/otp?identifier=${encodeURIComponent(EMAIL)}&from=login`),
    );
    expect(loginUser).toHaveBeenCalledWith({ identifier: 'asha', password: PASSWORD });
  });

  it('does not carry the box when it is not ticked', async () => {
    loginUser.mockResolvedValueOnce({ otpSent: true, message: '' });
    await signIn(false);

    await waitFor(() =>
      expect(push).toHaveBeenCalledWith(`/otp?identifier=${encodeURIComponent(EMAIL)}&from=login`),
    );
  });

  it('skips the code screen on a remembered device: the server has already signed the person in', async () => {
    loginUser.mockResolvedValueOnce({ otpSent: false, trustedDevice: true, message: '' });
    await signIn(false);

    // Into the app with replace: Back from the feed does not reopen sign-in.
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/feed'));
    expect(replace).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
  });

  it('only believes trustedDevice when it is exactly true', async () => {
    loginUser.mockResolvedValueOnce({ otpSent: true, trustedDevice: 'yes', message: '' });
    await signIn(false);

    await waitFor(() => expect(push).toHaveBeenCalledWith(expect.stringContaining('/otp?')));
  });
});
