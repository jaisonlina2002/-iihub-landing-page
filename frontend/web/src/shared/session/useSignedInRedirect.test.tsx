import { render, screen, waitFor } from '@testing-library/react';

import { getProfileSetup } from '@/features/profile/api/profileSetup';

import { hasSignedInHint, setSignedInHint } from './signedInHint';
import { useSignedInRedirect } from './useSignedInRedirect';

const replace = jest.fn();

jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
}));

jest.mock('@/features/profile/api/profileSetup', () => ({
  getProfileSetup: jest.fn(),
}));

const mockGetProfileSetup = getProfileSetup as jest.Mock;

function TestComponent() {
  const { checking, signedIn } = useSignedInRedirect();
  if (checking) return <div data-testid="checking">Checking session…</div>;
  return <div data-testid="content">Auth Screen (signedIn: {String(signedIn)})</div>;
}

describe('useSignedInRedirect', () => {
  beforeEach(() => {
    replace.mockReset();
    mockGetProfileSetup.mockReset();
    window.localStorage.clear();
  });

  it('an anonymous visitor (no hint) makes no API call and sees the page at once', async () => {
    render(<TestComponent />);

    expect(screen.getByTestId('content')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText(/signedIn: false/)).toBeInTheDocument());
    expect(mockGetProfileSetup).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });

  it('with the hint, checks the session and shows the skeleton meanwhile', async () => {
    setSignedInHint(true);
    mockGetProfileSetup.mockReturnValue(new Promise(() => undefined));

    render(<TestComponent />);

    expect(await screen.findByTestId('checking')).toBeInTheDocument();
    expect(mockGetProfileSetup).toHaveBeenCalledTimes(1);
    expect(replace).not.toHaveBeenCalled();
  });

  it('a signed-in account is replaced to /feed, keeping the skeleton', async () => {
    setSignedInHint(true);
    mockGetProfileSetup.mockResolvedValue({ username: 'asha' });

    render(<TestComponent />);

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/feed'));
    expect(screen.getByTestId('checking')).toBeInTheDocument();
  });

  it('a stale hint (session gone) is cleared and the page shows', async () => {
    setSignedInHint(true);
    mockGetProfileSetup.mockRejectedValue(new Error('Unauthorized'));

    render(<TestComponent />);

    await waitFor(() => expect(screen.getByTestId('content')).toBeInTheDocument());
    expect(hasSignedInHint()).toBe(false);
    expect(replace).not.toHaveBeenCalled();
  });
});
