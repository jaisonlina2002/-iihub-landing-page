import { act, fireEvent, render, screen } from '@testing-library/react';

import LandingNav from './LandingNav';
import { LANDING_THEME_ROOT_ID, LANDING_THEME_STORAGE_KEY } from './landingTheme';

function renderWithThemeRoot() {
  const root = document.createElement('div');
  root.id = LANDING_THEME_ROOT_ID;
  document.body.appendChild(root);
  render(<LandingNav />, { container: root });
  return root;
}

describe('Landing navigation bar', () => {
  beforeEach(() => {
    window.localStorage.removeItem(LANDING_THEME_STORAGE_KEY);
  });

  afterEach(() => {
    document.getElementById(LANDING_THEME_ROOT_ID)?.remove();
  });

  it('keeps the logo on the landing page for visitors', () => {
    window.localStorage.removeItem('i2hub_signed_in');
    render(<LandingNav />);
    expect(screen.getByRole('link', { name: 'I2HUB home' })).toHaveAttribute('href', '/');
  });

  it('sends a signed-in browser to the feed from the logo', async () => {
    window.localStorage.setItem('i2hub_signed_in', '1');
    await act(async () => {
      render(<LandingNav />);
    });
    expect(screen.getByRole('link', { name: 'I2HUB home' })).toHaveAttribute('href', '/feed');
    window.localStorage.removeItem('i2hub_signed_in');
  });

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

  it('switches the landing theme and stores the choice', () => {
    const root = renderWithThemeRoot();

    fireEvent.click(screen.getByRole('button', { name: 'Switch landing page to dark mode' }));
    expect(root).toHaveAttribute('data-landing-theme', 'dark');
    expect(window.localStorage.getItem(LANDING_THEME_STORAGE_KEY)).toBe('dark');
    expect(screen.getByRole('button', { name: 'Switch landing page to light mode' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Switch landing page to light mode' }));
    expect(root).toHaveAttribute('data-landing-theme', 'light');
    expect(window.localStorage.getItem(LANDING_THEME_STORAGE_KEY)).toBe('light');
  });

  it('picks up a saved dark theme on mount', async () => {
    const root = document.createElement('div');
    root.id = LANDING_THEME_ROOT_ID;
    root.setAttribute('data-landing-theme', 'dark');
    window.localStorage.setItem(LANDING_THEME_STORAGE_KEY, 'dark');
    document.body.appendChild(root);

    await act(async () => {
      render(<LandingNav />, { container: root });
    });
    expect(screen.getByRole('button', { name: 'Switch landing page to light mode' })).toBeInTheDocument();
  });
});
