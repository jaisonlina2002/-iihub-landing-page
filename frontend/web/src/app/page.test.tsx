import { render, screen } from '@testing-library/react';

import Home from './page';

jest.mock('@/shared/session/useSignedInRedirect', () => ({
  useSignedInRedirect: () => ({ checking: false, signedIn: false }),
}));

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

  it('stays server-rendered: only the tiny signed-in redirect runs in the browser', () => {
    // A 'use client' landing page would show visitors a skeleton and ask the API
    // on every visit; the signed-in check lives in SignedInRedirect instead.
    const fs = jest.requireActual<typeof import('node:fs')>('node:fs');
    const path = jest.requireActual<typeof import('node:path')>('node:path');
    const source = fs.readFileSync(path.join(process.cwd(), 'src/features/landing/LandingPage.tsx'), 'utf8');
    expect(source).not.toMatch(/^\s*['"]use client['"]/);
    expect(source).toContain('<SignedInRedirect />');
  });

  it('shows the Catalog of Opportunities carousel', () => {
    render(<Home />);

    const section = document.getElementById('posts') as HTMLElement;
    expect(section.querySelectorAll('[data-position]')).toHaveLength(15);
    expect(
      screen.getByRole('heading', { name: /what you can post/i })
    ).toBeTruthy();
  });
});
