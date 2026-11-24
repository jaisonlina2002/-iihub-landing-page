import { render, screen } from '@testing-library/react';

import { ForgotPasswordScreen } from './ForgotPasswordForm';
import { ResetPasswordScreen } from './ResetPasswordForm';
import OrgLoginForm from './OrgLoginForm';

let search = '';
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  useSearchParams: () => new URLSearchParams(search),
  // The screens carry the shared Back button, which reads the path.
  usePathname: () => '/forgot-password',
}));

describe('password recovery keeps each person on their own sign-in', () => {
  beforeEach(() => {
    search = '';
    // The page artwork loads its animation file with fetch, which tests do not have.
    global.fetch = jest.fn(() => new Promise(() => undefined)) as unknown as typeof fetch;
  });

  it('the organisation sign-in sends "Forgot password" to the organisation recovery', () => {
    render(<OrgLoginForm onSubmit={jest.fn()} />);
    expect(
      screen.getByRole('link', { name: /forgot password/i })
    ).toHaveAttribute('href', '/forgot-password?portal=org');
  });

  it('forgot password for an organisation returns to the organisation sign-in', () => {
    search = 'portal=org';
    render(<ForgotPasswordScreen />);
    expect(
      screen.getAllByRole('link', { name: /sign in/i })[0]
    ).toHaveAttribute('href', '/org/login');
  });

  it('forgot password for a member returns to the member sign-in', () => {
    render(<ForgotPasswordScreen />);
    expect(
      screen.getAllByRole('link', { name: /sign in/i })[0]
    ).toHaveAttribute('href', '/login');
  });

  it('opens on the code step when My account already asked for the code', () => {
    search = 'identifier=asha%40example.in&step=code';
    render(<ForgotPasswordScreen />);
    expect(
      screen.getByText('Enter the 6-digit code we sent you.')
    ).toBeInTheDocument();
  });

  it('the reset page for an organisation asks for a new code on the organisation route', () => {
    search = 'identifier=asha%40acme.in&code=123456&portal=org';
    render(<ResetPasswordScreen />);
    expect(
      screen.getByRole('link', { name: /request another/i })
    ).toHaveAttribute('href', '/forgot-password?portal=org');
  });

  it('a reset link with no code points back to the recovery page, not a dead end', () => {
    search = 'identifier=asha%40example.in';
    render(<ResetPasswordScreen />);
    expect(
      screen.getByRole('link', { name: /request a code/i })
    ).toHaveAttribute('href', '/forgot-password');
  });
});
