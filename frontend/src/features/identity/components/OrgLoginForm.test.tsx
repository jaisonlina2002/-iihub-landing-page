import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import OrgLoginForm from './OrgLoginForm';
import { OrgApiError } from '@/features/organization/api/org';
import {
  ACCOUNT_LOCKED_MESSAGE,
  GENERIC_ORG_LOGIN_ERROR,
  WRONG_PORTAL_MESSAGE,
} from '@/shared/validation/org';

const GOOD_IDENTIFIER = 'priya@acmeinnovations.in';
const GOOD_PASSWORD = 'Password@123';

async function fillValid(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(/official email or username/i), GOOD_IDENTIFIER);
  await user.type(screen.getByLabelText(/^password/i), GOOD_PASSWORD);
}

describe('OrgLoginForm (same layout as the member sign-in)', () => {
  it('has the member sign-in pieces: both fields and Forgot Password?', () => {
    render(<OrgLoginForm onSubmit={jest.fn()} />);

    expect(screen.getByLabelText(/official email or username/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^password/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/remember me/i)).not.toBeChecked();
    expect(screen.getByRole('link', { name: /forgot password/i })).toHaveAttribute(
      'href',
      '/forgot-password?portal=org',
    );
    expect(screen.getByRole('button', { name: 'Sign In' })).toBeInTheDocument();
  });

  it('has no Google button (organisations use email) and no second "register" link inside the form', () => {
    render(<OrgLoginForm onSubmit={jest.fn()} />);

    expect(screen.queryByRole('button', { name: /google/i })).not.toBeInTheDocument();
    // the page footer owns "Not registered yet?"; the form must not repeat it
    expect(screen.queryByText(/not registered yet/i)).not.toBeInTheDocument();
  });

  it('keeps Sign In disabled until both fields are valid', async () => {
    const user = userEvent.setup();
    render(<OrgLoginForm onSubmit={jest.fn()} />);
    const button = screen.getByRole('button', { name: 'Sign In' });

    expect(button).toBeDisabled();
    await user.type(screen.getByLabelText(/official email or username/i), GOOD_IDENTIFIER);
    expect(button).toBeDisabled();
    await user.type(screen.getByLabelText(/^password/i), GOOD_PASSWORD);
    expect(button).toBeEnabled();
  });

  it('never flags a field just for being visited — typing is what arms it', async () => {
    const user = userEvent.setup();
    render(<OrgLoginForm onSubmit={jest.fn()} />);

    const message = /enter your official email address or username/i;
    expect(screen.queryByText(message)).not.toBeInTheDocument();

    // Visiting and leaving an untouched field must stay silent: no red
    // error before the person has typed anything.
    await user.click(screen.getByLabelText(/official email or username/i));
    await user.tab();
    expect(screen.queryByText(message)).not.toBeInTheDocument();

    // A real edit arms validation - type, then clear, and the now-empty
    // field speaks because the person interacted with it.
    await user.type(screen.getByLabelText(/official email or username/i), 'x');
    await user.clear(screen.getByLabelText(/official email or username/i));
    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  it('submits the trimmed identifier and the password', async () => {
    const user = userEvent.setup();
    const onSubmit = jest.fn().mockResolvedValue(undefined);
    render(<OrgLoginForm onSubmit={onSubmit} />);

    await user.type(screen.getByLabelText(/official email or username/i), `  ${GOOD_IDENTIFIER}  `);
    await user.type(screen.getByLabelText(/^password/i), GOOD_PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Sign In' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(GOOD_IDENTIFIER, GOOD_PASSWORD));
  });

  it('shows "Signing in..." and disables the button while the request is pending', async () => {
    const user = userEvent.setup();
    let release: () => void = () => undefined;
    const onSubmit = jest.fn(
      () => new Promise<void>((resolve) => { release = resolve; }),
    );
    render(<OrgLoginForm onSubmit={onSubmit} />);

    await fillValid(user);
    await user.click(screen.getByRole('button', { name: 'Sign In' }));

    const busy = await screen.findByRole('button', { name: /signing in/i });
    expect(busy).toBeDisabled();
    release();
    expect(await screen.findByRole('button', { name: 'Sign In' })).toBeInTheDocument();
  });

  describe('when sign-in fails', () => {
    async function submitFailing(error: unknown, props: Partial<Parameters<typeof OrgLoginForm>[0]> = {}) {
      const user = userEvent.setup();
      render(<OrgLoginForm onSubmit={jest.fn().mockRejectedValue(error)} {...props} />);
      await fillValid(user);
      await user.click(screen.getByRole('button', { name: 'Sign In' }));
    }

    it('a 403 is the WRONG-PORTAL guidance with a link to the member sign-in, not "invalid password"', async () => {
      await submitFailing(new OrgApiError('ignored', { status: 403 }), {
        memberLoginHref: '/login?from=org',
      });

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(WRONG_PORTAL_MESSAGE);
      expect(screen.getByRole('link', { name: /go to member sign in/i })).toHaveAttribute(
        'href',
        '/login?from=org',
      );
      expect(screen.queryByText(GENERIC_ORG_LOGIN_ERROR)).not.toBeInTheDocument();
    });

    it('a 401 gives one identical credential message that confirms nothing', async () => {
      await submitFailing(new OrgApiError('ignored', { status: 401 }));
      expect(await screen.findByRole('alert')).toHaveTextContent(GENERIC_ORG_LOGIN_ERROR);
      expect(screen.queryByRole('link', { name: /go to member sign in/i })).not.toBeInTheDocument();
    });

    it('a 429 tells the person the account is temporarily locked', async () => {
      await submitFailing(new OrgApiError('ignored', { status: 429 }));
      expect(await screen.findByRole('alert')).toHaveTextContent(ACCOUNT_LOCKED_MESSAGE);
    });

    it('clears the error as soon as the person edits a field', async () => {
      const user = userEvent.setup();
      render(<OrgLoginForm onSubmit={jest.fn().mockRejectedValue(new OrgApiError('x', { status: 401 }))} />);
      await fillValid(user);
      await user.click(screen.getByRole('button', { name: 'Sign In' }));
      await screen.findByRole('alert');

      await user.type(screen.getByLabelText(/^password/i), '!');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  describe('Remember me', () => {
    beforeEach(() => window.localStorage.clear());

    it('keeps the email, never the password, when ticked', async () => {
      const user = userEvent.setup();
      render(<OrgLoginForm onSubmit={jest.fn().mockResolvedValue(undefined)} />);
      await fillValid(user);
      await user.click(screen.getByLabelText(/remember me/i));
      await user.click(screen.getByRole('button', { name: 'Sign In' }));

      await waitFor(() =>
        expect(window.localStorage.getItem('i2hub.orgLogin.identifier')).toBe(GOOD_IDENTIFIER),
      );
      expect(JSON.stringify(window.localStorage)).not.toContain(GOOD_PASSWORD);
    });

    it('fills the email in next time, with the box ticked', () => {
      window.localStorage.setItem('i2hub.orgLogin.identifier', GOOD_IDENTIFIER);
      render(<OrgLoginForm onSubmit={jest.fn()} />);
      expect(screen.getByLabelText(/official email or username/i)).toHaveValue(GOOD_IDENTIFIER);
      expect(screen.getByLabelText(/remember me/i)).toBeChecked();
    });

    it('forgets the email when the box is cleared and the form is submitted', async () => {
      window.localStorage.setItem('i2hub.orgLogin.identifier', GOOD_IDENTIFIER);
      const user = userEvent.setup();
      render(<OrgLoginForm onSubmit={jest.fn().mockResolvedValue(undefined)} />);
      await user.type(screen.getByLabelText(/^password/i), GOOD_PASSWORD);
      await user.click(screen.getByLabelText(/remember me/i));
      await user.click(screen.getByRole('button', { name: 'Sign In' }));

      await waitFor(() =>
        expect(window.localStorage.getItem('i2hub.orgLogin.identifier')).toBeNull(),
      );
    });
  });
});
