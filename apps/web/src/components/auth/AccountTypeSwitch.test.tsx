import { render, screen, within } from '@testing-library/react';
import AccountTypeSwitch from './AccountTypeSwitch';

describe('AccountTypeSwitch', () => {
  describe('on the member (individual) pages', () => {
    it('offers one Organisation / Institute badge on sign-in, with the sign-in prompt', () => {
      render(<AccountTypeSwitch current="individual" mode="signin" />);

      const nav = screen.getByRole('navigation', { name: /choose an account type/i });
      expect(within(nav).getByText('Login as')).toBeInTheDocument();
      expect(within(nav).getByRole('link', { name: 'Organisation / Institute' })).toHaveAttribute(
        'href',
        '/org/login',
      );
      expect(within(nav).getAllByRole('link')).toHaveLength(1);
    });

    it('points the badge at the org SIGN-UP page when the page is a sign-up', () => {
      render(<AccountTypeSwitch current="individual" mode="signup" />);

      expect(screen.getByText('Sign up as')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /organisation \/ institute/i })).toHaveAttribute(
        'href',
        '/org/signup',
      );
    });

    it('does not show a badge for the account type the page already is', () => {
      render(<AccountTypeSwitch current="individual" mode="signin" />);
      expect(screen.queryByText('Individual')).not.toBeInTheDocument();
    });
  });

  describe('on the organisation / institute pages', () => {
    it('offers a way back to Individual on sign-in and on sign-up', () => {
      const { rerender } = render(<AccountTypeSwitch current="organisation" mode="signin" />);
      expect(screen.getByRole('link', { name: /individual/i })).toHaveAttribute('href', '/login');
      expect(screen.queryByText(/organisation \/ institute/i)).not.toBeInTheDocument();

      rerender(<AccountTypeSwitch current="organisation" mode="signup" />);
      expect(screen.getByRole('link', { name: /individual/i })).toHaveAttribute('href', '/signup');
    });
  });

  it('has no separate Institute badge and no "coming soon" placeholder: institutes use the organisation door', () => {
    const { container } = render(<AccountTypeSwitch current="individual" mode="signin" />);

    expect(screen.queryByText(/^institute$/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/soon/i)).not.toBeInTheDocument();
    expect(container.querySelector('[aria-disabled]')).toBeNull();
  });
});
