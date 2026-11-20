import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import LoginHero, { LoginBackdrop } from './LoginHero';
import LoginView from './LoginView';

const IDENTIFIER = 'priya@acmeinnovations.in';
const PASSWORD = 'Password@123';

async function fillValid(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(/email or username/i), IDENTIFIER);
  await user.type(screen.getByLabelText(/^password/i), PASSWORD);
}

describe('LoginView (redesigned sign-in)', () => {
  describe('the page', () => {
    it('leads with one "Sign in to I2HUB" heading and keeps every sign-in control', () => {
      render(<LoginView />);

      expect(screen.getByRole('heading', { level: 1, name: 'Sign in to I2HUB' })).toBeInTheDocument();
      expect(screen.getByText(/enter your details to pick up where you left off/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/email or username/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/^password/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/^remember me$/i)).not.toBeChecked();
      expect(screen.getByRole('link', { name: /forgot password/i })).toHaveAttribute(
        'href',
        '/forgot-password',
      );
      expect(screen.getByRole('button', { name: 'Sign In' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /continue with google/i })).toBeInTheDocument();
    });

    it('lets the person show and hide the password with an eye button', async () => {
      const user = userEvent.setup();
      render(<LoginView />);

      const field = screen.getByLabelText(/^password/i);
      await user.type(field, PASSWORD);
      expect(field).toHaveAttribute('type', 'password');

      await user.click(screen.getByRole('button', { name: /show password/i }));
      expect(field).toHaveAttribute('type', 'text');
      expect(field).toHaveValue(PASSWORD);

      await user.click(screen.getByRole('button', { name: /hide password/i }));
      expect(field).toHaveAttribute('type', 'password');
    });

    it('shows the brand panel headline and the account-type badges, with no feature chips', () => {
      render(<LoginView />);

      expect(
        screen.getByRole('heading', { level: 2, name: /turn your ideas into verified impact/i }),
      ).toBeInTheDocument();
      ['Verified projects', 'Token ledger', 'Circle connections'].forEach((chip) =>
        expect(screen.queryByText(chip)).not.toBeInTheDocument(),
      );

      const nav = screen.getByRole('navigation', { name: /choose an account type/i });
      expect(within(nav).getByRole('link', { name: /organization/i })).toHaveAttribute(
        'href',
        '/org/login',
      );
    });

    it('links to sign-up and forgot-password using the hrefs it is given', () => {
      render(<LoginView signupHref="/signup?callbackUrl=%2Fhome" forgotPasswordHref="/reset" />);

      expect(screen.getByRole('link', { name: /create an account/i })).toHaveAttribute(
        'href',
        '/signup?callbackUrl=%2Fhome',
      );
      expect(screen.getByRole('link', { name: /forgot password/i })).toHaveAttribute('href', '/reset');
    });
  });

  describe('the form still behaves', () => {
    it('keeps Sign In disabled until both fields are valid', async () => {
      const user = userEvent.setup();
      render(<LoginView onSubmit={jest.fn()} />);
      const button = screen.getByRole('button', { name: 'Sign In' });

      expect(button).toBeDisabled();
      await fillValid(user);
      expect(button).toBeEnabled();
    });

    it('submits the identifier, password and the Remember me choice', async () => {
      const user = userEvent.setup();
      const onSubmit = jest.fn().mockResolvedValue(undefined);
      render(<LoginView onSubmit={onSubmit} />);

      await fillValid(user);
      await user.click(screen.getByLabelText(/^remember me$/i));
      await user.click(screen.getByRole('button', { name: 'Sign In' }));

      await waitFor(() =>
        expect(onSubmit).toHaveBeenCalledWith({
          identifier: IDENTIFIER,
          password: PASSWORD,
          rememberMe: true,
        }),
      );
    });

    it('shows "Signing in..." while the request is pending', async () => {
      const user = userEvent.setup();
      let release: () => void = () => undefined;
      render(
        <LoginView
          onSubmit={() =>
            new Promise<void>((resolve) => {
              release = resolve;
            })
          }
        />,
      );

      await fillValid(user);
      await user.click(screen.getByRole('button', { name: 'Sign In' }));
      expect(await screen.findByRole('button', { name: /signing in/i })).toBeDisabled();
      release();
      expect(await screen.findByRole('button', { name: 'Sign In' })).toBeInTheDocument();
    });

    it('shows an alert when sign-in fails and clears it when the person edits a field', async () => {
      const user = userEvent.setup();
      render(<LoginView onSubmit={jest.fn().mockRejectedValue({ status: 401 })} />);

      await fillValid(user);
      await user.click(screen.getByRole('button', { name: 'Sign In' }));
      expect(await screen.findByRole('alert')).toBeInTheDocument();

      await user.type(screen.getByLabelText(/^password/i), '!');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  describe('the banners above the form', () => {
    it.each([
      [{ sessionExpired: true }, /session expired/i],
      [{ sessionExpired: true, signedOutElsewhere: true }, /signed out from another device/i],
      [{ pendingApproval: true }, /waiting for approval/i],
      [{ verified: true }, /account verified/i],
      [{ googleNotice: 'cancelled' as const }, /google sign-in was cancelled/i],
      [{ googleNotice: 'failed' as const }, /could not complete google sign-in/i],
    ])('shows the right banner for %j', (props, text) => {
      render(<LoginView {...props} />);
      expect(screen.getByText(text)).toBeInTheDocument();
    });

    it('shows no banner by default', () => {
      render(<LoginView />);
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });
  });
});

describe('LoginBackdrop (the blue panel background)', () => {
  it('is decorative, carries no text, and stops moving for reduced motion', () => {
    const { container } = render(<LoginBackdrop />);
    const root = container.firstElementChild as HTMLElement;

    expect(root).toHaveAttribute('aria-hidden', 'true');
    expect(root.textContent?.replace(/\s+/g, ' ').includes('@keyframes ih-orb')).toBe(true);
    expect(container.querySelector('style')?.textContent).toMatch(
      /@media \(prefers-reduced-motion: reduce\)[^}]*animation: none/,
    );
    expect(container.querySelectorAll('.ih-orb')).toHaveLength(3);
    expect(root.querySelectorAll('a, button, input, [tabindex]')).toHaveLength(0);
  });

  it('has no dot texture', () => {
    const { container } = render(<LoginBackdrop />);
    expect(container.innerHTML).not.toContain('radial-gradient(#fff_1px');
  });
});

describe('LoginHero (the animated scene)', () => {
  it('is decorative: hidden from assistive technology and nothing inside can take focus', () => {
    const { container } = render(<LoginHero />);
    const svg = container.querySelector('svg');

    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveAttribute('focusable', 'false');
    expect(svg?.querySelectorAll('a, button, input, [tabindex]')).toHaveLength(0);
  });

  it('animates with CSS only, and stops for people who prefer reduced motion', () => {
    const { container } = render(<LoginHero />);
    const css = container.querySelector('svg style')?.textContent ?? '';

    ['ih-float', 'ih-flow', 'ih-spin', 'ih-pulse', 'ih-twinkle', 'ih-drift', 'ih-grow'].forEach(
      (name) => expect(css).toContain(`@keyframes ${name}`),
    );
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)[^}]*animation: none/);
  });

  it('draws the four orbiting nodes and the two status pills', () => {
    const { container } = render(<LoginHero />);
    const text = container.textContent ?? '';

    expect(text).toContain('Idea verified');
    expect(text).toContain('New connection');
    expect(container.querySelectorAll('.ih-float, .ih-float-b, .ih-float-c, .ih-float-d').length).toBeGreaterThanOrEqual(7);
  });
});
