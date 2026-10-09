import { render, screen } from '@testing-library/react';

import Home from './page';

describe('Home (landing) page', () => {
  it('shows a single top-level heading', () => {
    render(<Home />);

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('links to sign-up and log-in', () => {
    render(<Home />);

    const signup = screen.getAllByRole('link', {
      name: /create your account/i,
    });
    const login = screen.getAllByRole('link', { name: /^log in$/i });

    expect(signup.every((a) => a.getAttribute('href') === '/signup')).toBe(
      true
    );
    expect(login.every((a) => a.getAttribute('href') === '/login')).toBe(true);
  });

  it('lists all 15 post types', () => {
    render(<Home />);

    const section = document.getElementById('posts') as HTMLElement;
    expect(section.querySelectorAll('li')).toHaveLength(15);
  });
});
