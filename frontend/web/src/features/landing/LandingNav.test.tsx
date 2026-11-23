import { fireEvent, render, screen } from '@testing-library/react';

import LandingNav from './LandingNav';

describe('Landing navigation bar', () => {
  it('links to the page sections, log in and sign up', () => {
    render(<LandingNav />);

    const primary = screen.getByRole('navigation', { name: 'Primary' });
    for (const label of ['Ecosystem', 'Who it is for', 'How you grow', 'Organisations']) {
      expect(primary).toHaveTextContent(label);
    }
    expect(screen.getByRole('link', { name: 'Ecosystem' })).toHaveAttribute('href', '#ecosystem');
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
    expect(screen.getByRole('link', { name: 'Sign up free' })).toHaveAttribute('href', '/signup');
  });

  it('opens and closes the phone menu', () => {
    render(<LandingNav />);
    const button = screen.getByRole('button', { name: 'Open menu' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('navigation', { name: 'Mobile' })).not.toBeInTheDocument();

    fireEvent.click(button);
    expect(screen.getByRole('button', { name: 'Close menu' })).toHaveAttribute('aria-expanded', 'true');
    const menu = screen.getByRole('navigation', { name: 'Mobile' });
    expect(menu).toHaveTextContent('Organisations');
    // On the narrowest phones Log in lives in the menu, not the bar.
    expect(menu.querySelector('a[href="/login"]')).toHaveTextContent('Log in');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('navigation', { name: 'Mobile' })).not.toBeInTheDocument();
  });

  it('closes the phone menu after a section link is chosen', () => {
    render(<LandingNav />);
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }));
    const menu = screen.getByRole('navigation', { name: 'Mobile' });
    fireEvent.click(menu.querySelector('a[href="#who"]') as HTMLElement);
    expect(screen.queryByRole('navigation', { name: 'Mobile' })).not.toBeInTheDocument();
  });
});
