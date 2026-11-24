import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import WelcomePage from '@/app/welcome/page';
import OrgLoginPage from '@/app/org/login/page';
import OrgWelcomePage from '@/app/org/welcome/page';
import LoginForm from '@/features/identity/components/LoginForm';
import { loginUser } from '@/features/identity/api/auth';
import { loginOrganisation } from '@/features/organization/api/org';

const push = jest.fn();
const replace = jest.fn();

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace }),
  useSearchParams: () => new URLSearchParams(''),
  usePathname: () => '/',
}));

jest.mock('@/features/identity/api/auth', () => ({
  loginUser: jest.fn(),
}));

jest.mock('@/features/organization/api/org', () => ({
  loginOrganisation: jest.fn(),
}));

jest.mock('@/shared/session/useMe', () => ({
  useMe: () => ({ me: null, error: 'signed out' }),
}));

jest.mock('@/features/identity/components/AuthAnimation', () => ({
  __esModule: true,
  default: () => null,
}));

describe('Into-the-app steps use replace instead of push', () => {
  beforeEach(() => {
    push.mockReset();
    replace.mockReset();
    (loginUser as jest.Mock).mockReset();
    (loginOrganisation as jest.Mock).mockReset();
  });

  it('WelcomePage: createProfile calls router.replace', () => {
    render(<WelcomePage />);

    fireEvent.click(screen.getByRole('button', { name: /Create Profile/i }));

    expect(replace).toHaveBeenCalledWith('/profile-setup');
    expect(push).not.toHaveBeenCalled();
  });

  it('WelcomePage: maybeLater calls router.replace', () => {
    render(<WelcomePage />);

    fireEvent.click(screen.getByRole('button', { name: /Maybe Later/i }));

    expect(replace).toHaveBeenCalledWith('/feed');
    expect(push).not.toHaveBeenCalled();
  });

  it('LoginForm: trustedDevice direct sign-in calls router.replace', async () => {
    (loginUser as jest.Mock).mockResolvedValueOnce({
      trustedDevice: true,
      user: { email: 'asha@acme.in' },
    });

    render(<LoginForm />);

    fireEvent.change(screen.getByLabelText(/Email or Username/i), {
      target: { value: 'asha@acme.in' },
    });
    fireEvent.change(screen.getByLabelText(/^Password/i), {
      target: { value: 'Secret123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Sign In/i }));

    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/feed');
    });
    expect(push).not.toHaveBeenCalled();
  });

  it('OrgLoginPage: loginOrganisation submit calls router.replace', async () => {
    (loginOrganisation as jest.Mock).mockResolvedValueOnce({});

    render(<OrgLoginPage />);

    fireEvent.change(screen.getByLabelText(/Official Email or Username/i), {
      target: { value: 'admin@acme.in' },
    });
    fireEvent.change(screen.getByLabelText(/^Password/i), {
      target: { value: 'Secret123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Sign In/i }));

    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/feed');
    });
    expect(push).not.toHaveBeenCalled();
  });

  it('OrgWelcomePage: skip calls router.replace', () => {
    render(<OrgWelcomePage />);

    fireEvent.click(screen.getByRole('button', { name: /Skip for now/i }));

    expect(replace).toHaveBeenCalledWith('/feed');
    expect(push).not.toHaveBeenCalled();
  });
});
