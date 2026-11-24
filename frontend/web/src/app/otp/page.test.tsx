import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import OtpPage from './page';

const push = jest.fn();
const replace = jest.fn();
let search = '';
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace }),
  useSearchParams: () => new URLSearchParams(search),
  usePathname: () => '/otp',
}));

jest.mock('@/shared/session/useMe', () => ({
  useMe: () => ({ me: null, error: 'signed out' }),
}));

const verifyOtp = jest.fn();
const resendOtp = jest.fn();
jest.mock('@/features/identity/api/auth', () => ({
  verifyOtp: (...args: unknown[]) => verifyOtp(...args),
  resendOtp: (...args: unknown[]) => resendOtp(...args),
}));

/** Types the six digits of a code into the boxes. */
function enterCode(code: string) {
  const boxes = screen.getAllByRole('textbox');
  code.split('').forEach((digit, i) => {
    fireEvent.change(boxes[i], { target: { value: digit } });
  });
  fireEvent.click(screen.getByRole('button', { name: /verify/i }));
}

describe('Code verification screen (/otp)', () => {
  beforeEach(() => {
    // The page's animation loads its file with fetch, which tests do not have.
    global.fetch = jest.fn(() => new Promise(() => undefined)) as unknown as typeof fetch;
    push.mockReset();
    replace.mockReset();
    verifyOtp.mockReset();
    resendOtp.mockReset();
    search = '';
  });

  it('an organisation admin who verifies the work-email code sees the verified screen', async () => {
    search = 'identifier=asha%40acme.in&kind=org';
    verifyOtp.mockResolvedValueOnce({ accountState: 'active' });
    render(<OtpPage />);

    enterCode('123456');
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/org/welcome'));
    expect(verifyOtp).toHaveBeenCalledWith({ identifier: 'asha@acme.in', otp: '123456' });
  });

  it('sends an organisation admin to organisation sign-in if the account is not active', async () => {
    search = 'identifier=asha%40acme.in&kind=org';
    verifyOtp.mockResolvedValueOnce({ accountState: 'pending_verification' });
    render(<OtpPage />);

    enterCode('123456');
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/org/login'));
  });

  it('keeps individuals on the welcome screen', async () => {
    search = 'identifier=priya%40example.in';
    verifyOtp.mockResolvedValueOnce({ accountState: 'active' });
    render(<OtpPage />);

    enterCode('123456');
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/welcome'));
  });

  it('sends "remember this device" with the code only when the sign-in box was ticked', async () => {
    search = 'identifier=priya%40example.in&from=login&remember=1';
    verifyOtp.mockResolvedValueOnce({ accountState: 'active' });
    render(<OtpPage />);

    enterCode('123456');
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/feed'));
    expect(verifyOtp).toHaveBeenCalledWith({
      identifier: 'priya@example.in',
      otp: '123456',
      rememberMe: true,
    });
  });

  it('does not ask to remember the device when the box was not ticked, or outside sign-in', async () => {
    search = 'identifier=priya%40example.in&from=login';
    verifyOtp.mockResolvedValueOnce({ accountState: 'active' });
    const { unmount } = render(<OtpPage />);
    enterCode('123456');
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/feed'));
    expect(verifyOtp).toHaveBeenLastCalledWith({ identifier: 'priya@example.in', otp: '123456' });
    unmount();

    // `remember=1` on a sign-up code screen is ignored: only a sign-in can remember a device.
    search = 'identifier=priya%40example.in&remember=1';
    verifyOtp.mockResolvedValueOnce({ accountState: 'active' });
    render(<OtpPage />);
    enterCode('654321');
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/welcome'));
    expect(verifyOtp).toHaveBeenLastCalledWith({ identifier: 'priya@example.in', otp: '654321' });
  });

  it('says so when the code could not be sent, and offers Resend', () => {
    search = 'identifier=asha%40acme.in&kind=org&resend=1';
    render(<OtpPage />);

    expect(screen.getByText(/could not send your code/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /resend/i })).toBeInTheDocument();
  });

  it('stays on the screen with an error for a wrong code', async () => {
    search = 'identifier=asha%40acme.in&kind=org';
    verifyOtp.mockRejectedValueOnce(Object.assign(new Error('Invalid code'), { status: 400 }));
    render(<OtpPage />);

    enterCode('000000');
    await waitFor(() => expect(verifyOtp).toHaveBeenCalled());
    expect(push).not.toHaveBeenCalled();
  });
});
