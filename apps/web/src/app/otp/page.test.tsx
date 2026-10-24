import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import OtpPage from './page';

const push = jest.fn();
let search = '';
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => new URLSearchParams(search),
}));

const verifyOtp = jest.fn();
const resendOtp = jest.fn();
jest.mock('@/lib/api/auth', () => ({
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
    verifyOtp.mockReset();
    resendOtp.mockReset();
    search = '';
  });

  it('an organisation admin who verifies the work-email code lands on the organisation page', async () => {
    search = 'identifier=asha%40acme.in&kind=org';
    verifyOtp.mockResolvedValueOnce({ accountState: 'active' });
    render(<OtpPage />);

    enterCode('123456');
    await waitFor(() => expect(push).toHaveBeenCalledWith('/org/landing'));
    expect(verifyOtp).toHaveBeenCalledWith({ identifier: 'asha@acme.in', otp: '123456' });
  });

  it('sends an organisation admin to organisation sign-in if the account is not active', async () => {
    search = 'identifier=asha%40acme.in&kind=org';
    verifyOtp.mockResolvedValueOnce({ accountState: 'pending_verification' });
    render(<OtpPage />);

    enterCode('123456');
    await waitFor(() => expect(push).toHaveBeenCalledWith('/org/login'));
  });

  it('keeps individuals on the welcome screen', async () => {
    search = 'identifier=priya%40example.in';
    verifyOtp.mockResolvedValueOnce({ accountState: 'active' });
    render(<OtpPage />);

    enterCode('123456');
    await waitFor(() => expect(push).toHaveBeenCalledWith('/welcome'));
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
