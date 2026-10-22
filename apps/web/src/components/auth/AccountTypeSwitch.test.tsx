import { render, screen, within } from '@testing-library/react';
import AccountTypeSwitch from './AccountTypeSwitch';

describe('AccountTypeSwitch', () => {
  describe('on the member (individual) pages', () => {
    it('offers Organisation and Institute on sign-in, with the sign-in prompt', () => {
      render(<AccountTypeSwitch current="individual" mode="signin" />);

      const nav = screen.getByRole('navigation', { name: /choose an account type/i });
      expect(within(nav).getByText('Login as')).toBeInTheDocument();
      expect(within(nav).getByRole('link', { name: /organisation/i })).toHaveAttribute(
        'href',
        '/org/login',
      );
      expect(within(nav).getByText('Institute')).toBeInTheDocument();
    });

    it('points Organisation at the org SIGN-UP page when the page is a sign-up', () => {
      render(<AccountTypeSwitch current="individual" mode="signup" />);

      expect(screen.getByText('Sign up as')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /organisation/i })).toHaveAttribute(
        'href',
        '/org/signup',
      );
    });

    it('does not show a badge for the account type the page already is', () => {
      render(<AccountTypeSwitch current="individual" mode="signin" />);
      expect(screen.queryByText('Individual')).not.toBeInTheDocument();
    });
  });

  describe('on the organisation pages', () => {
    it('offers a way back to Individual on sign-in and on sign-up', () => {
      const { rerender } = render(<AccountTypeSwitch current="organisation" mode="signin" />);
      expect(screen.getByRole('link', { name: /individual/i })).toHaveAttribute('href', '/login');
      expect(screen.queryByText('Organisation')).not.toBeInTheDocument();

      rerender(<AccountTypeSwitch current="organisation" mode="signup" />);
      expect(screen.getByRole('link', { name: /individual/i })).toHaveAttribute('href', '/signup');
    });
  });

  describe('the Institute badge (no pages yet)', () => {
    it('is shown but is not a link, and says it is coming soon', () => {
      render(<AccountTypeSwitch current="individual" mode="signin" />);

      const institute = screen.getByText('Institute').closest('span[aria-disabled]');
      expect(institute).not.toBeNull();
      expect(institute).toHaveAttribute('aria-disabled', 'true');
      expect(institute).toHaveAttribute('title', expect.stringMatching(/coming soon/i));
      expect(within(institute as HTMLElement).getByText('Soon')).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: /institute/i })).not.toBeInTheDocument();
    });

    it('is also shown on the organisation pages', () => {
      render(<AccountTypeSwitch current="organisation" mode="signup" />);
      expect(screen.getByText('Institute')).toBeInTheDocument();
    });

    it('is left out on an institute page (nothing links to itself)', () => {
      render(<AccountTypeSwitch current="institute" mode="signin" />);
      expect(screen.queryByText('Institute')).not.toBeInTheDocument();
      expect(screen.getAllByRole('link')).toHaveLength(2);
    });
  });
});
