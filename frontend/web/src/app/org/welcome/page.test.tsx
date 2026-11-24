import { fireEvent, render, screen } from '@testing-library/react';

import OrgWelcomePage from './page';

const push = jest.fn();
const replace = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ push, replace }) }));

describe('Organisation welcome (after the work-email code)', () => {
  beforeEach(() => {
    push.mockClear();
    replace.mockClear();
  });

  it('confirms the verification and lists the steps left', () => {
    render(<OrgWelcomePage />);
    expect(screen.getByRole('heading', { name: 'Successfully verified' })).toBeInTheDocument();
    expect(screen.getByText('Steps to complete your profile')).toBeInTheDocument();
    expect(screen.getByText('2 of 5 done')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Profile progress' })).toHaveAttribute('aria-valuenow', '2');
  });

  it('leads to the profile steps', () => {
    render(<OrgWelcomePage />);
    expect(screen.getByRole('link', { name: 'Complete your profile' })).toHaveAttribute('href', '/org/profile-setup');
  });

  it('skips to the feed', () => {
    render(<OrgWelcomePage />);
    fireEvent.click(screen.getByRole('button', { name: 'Skip for now' }));
    // replace: Back from the feed must not reopen the welcome screen.
    expect(replace).toHaveBeenCalledWith('/feed');
  });
});
