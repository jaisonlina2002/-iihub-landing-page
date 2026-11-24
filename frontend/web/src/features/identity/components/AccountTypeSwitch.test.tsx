import { render, screen, within } from '@testing-library/react';
import AccountTypeSwitch from './AccountTypeSwitch';

describe('AccountTypeSwitch (Individual | Organization toggle)', () => {
  describe('on the member (individual) pages', () => {
    it('shows both options, with Individual selected and Organization as a link to the org sign-in', () => {
      render(<AccountTypeSwitch current="individual" mode="signin" />);

      const nav = screen.getByRole('navigation', { name: /choose an account type/i });
      const selected = within(nav).getByText('Individual');
      expect(selected).toHaveAttribute('aria-current', 'page');
      expect(selected.tagName).toBe('SPAN');

      const other = within(nav).getByRole('link', { name: 'Organization' });
      expect(other).toHaveAttribute('href', '/org/login');
      expect(within(nav).getAllByRole('link')).toHaveLength(1);
    });

    it('points the other option at the org SIGN-UP page when the page is a sign-up', () => {
      render(<AccountTypeSwitch current="individual" mode="signup" />);
      expect(screen.getByRole('link', { name: 'Organization' })).toHaveAttribute(
        'href',
        '/org/signup',
      );
    });
  });

  describe('on the organization / institute pages', () => {
    it('shows Organization selected, and Individual as the way back', () => {
      const { rerender } = render(<AccountTypeSwitch current="organisation" mode="signin" />);
      expect(screen.getByText('Organization')).toHaveAttribute('aria-current', 'page');
      expect(screen.getByRole('link', { name: 'Individual' })).toHaveAttribute('href', '/login');

      rerender(<AccountTypeSwitch current="organisation" mode="signup" />);
      expect(screen.getByRole('link', { name: 'Individual' })).toHaveAttribute('href', '/signup');
    });
  });

  it('always shows exactly two options and no "coming soon" placeholder: institutes use the organization door', () => {
    const { container } = render(<AccountTypeSwitch current="individual" mode="signin" />);

    expect(container.querySelectorAll('nav > *')).toHaveLength(2);
    expect(screen.queryByText(/soon/i)).not.toBeInTheDocument();
    expect(container.querySelector('[aria-disabled]')).toBeNull();
  });
});
