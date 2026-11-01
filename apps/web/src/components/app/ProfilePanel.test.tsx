import { fireEvent, render, screen, within } from '@testing-library/react';

import AppShell from './AppShell';
import ProfilePanel from './ProfilePanel';

jest.mock('next/navigation', () => ({
  usePathname: () => '/feed',
  useRouter: () => ({ push: jest.fn() }),
}));

const emptyMonth = { month: '', year: '' };
const me = {
  username: 'abhishek.patel',
  location: 'Patna, Bihar',
  about: 'Developing lightweight electronic telemetry arrays.',
  avatarUrl: '',
  personas: ['Student'],
  education: [
    { institution: 'IIT Patna', level: 'Bachelor', degree: 'B.Tech Mechatronics', grade: '', start: { month: '8', year: '2022' }, end: { month: '5', year: '2026' }, current: false },
    { institution: 'KV Kankarbagh', level: 'Higher secondary', degree: '', grade: '', start: { month: '4', year: '2018' }, end: { month: '3', year: '2022' }, current: false },
  ],
  experience: [
    { organisation: 'IIT Patna Agritech Lab', jobTitle: 'Robotics Intern', start: { month: '1', year: '2026' }, end: emptyMonth, current: true },
  ],
  skills: ['ROS2'],
  languages: [],
  linkedin: '',
  portfolio: '',
};

jest.mock('./useMe', () => ({
  useMe: () => ({ me, error: null }),
}));
jest.mock('@/components/account/AccountSections', () => ({
  useAccountDetails: () => ({ fullName: 'Abhishek Patel', emailVerified: true }),
}));
jest.mock('@/lib/posts/credits', () => ({
  ...jest.requireActual('@/lib/posts/credits'),
  fetchCreditState: jest.fn().mockResolvedValue({
    status: 'ready',
    summary: { accountType: 'individual', balance: 3, canPublish: true },
  }),
}));

describe('Profile panel', () => {
  it('shows the name, headline, about text and an Edit button on each section', () => {
    render(<ProfilePanel />);
    expect(screen.getByRole('heading', { name: /Abhishek Patel/ })).toBeInTheDocument();
    expect(screen.getByLabelText('Verified')).toBeInTheDocument();
    expect(screen.getByText('Robotics Intern · IIT Patna Agritech Lab')).toBeInTheDocument();
    expect(screen.getByText(/lightweight electronic telemetry/)).toBeInTheDocument();
    // Every section carries its own Edit button, and none goes to the setup wizard.
    for (const name of ['Edit about me', 'Edit career timeline', 'Edit skills and links']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
    expect(screen.queryByRole('link', { name: /edit/i })).toBeNull();
  });

  it('lists work and study together, newest first', () => {
    render(<ProfilePanel />);
    const items = screen.getAllByRole('listitem').filter((li) => li.closest('ol'));
    expect(items.map((li) => li.textContent)).toEqual([
      expect.stringContaining('Robotics Intern'),
      expect.stringContaining('B.Tech Mechatronics'),
      expect.stringContaining('Higher secondary'),
    ]);
  });

  it('shows the real credit balance in the ledger section', async () => {
    render(<ProfilePanel />);
    expect(await screen.findByText('3 credits')).toBeInTheDocument();
  });
});

describe('Edit buttons', () => {
  it('ask the editor for the right section', () => {
    const heard: string[] = [];
    const listen = (e: Event) => heard.push((e as CustomEvent<string>).detail);
    window.addEventListener('iihub:edit-profile', listen);
    render(<ProfilePanel />);

    fireEvent.click(screen.getByRole('button', { name: 'Edit about me' }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit career timeline' }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit skills and links' }));

    expect(heard).toEqual(['about', 'timeline', 'skills']);
    window.removeEventListener('iihub:edit-profile', listen);
  });
});

describe('Opening the panel from the shell', () => {
  it('My profile in the account menu opens the side panel instead of a page, and Esc closes it', () => {
    render(<AppShell>content</AppShell>);
    expect(screen.queryByRole('dialog', { name: 'My Profile' })).toBeNull();

    const trigger = screen.getByRole('button', { name: 'My account menu' });
    fireEvent.click(trigger);
    const menu = document.getElementById(trigger.getAttribute('aria-controls')!) as HTMLElement;
    fireEvent.click(within(menu).getByRole('button', { name: 'My profile' }));
    expect(screen.getByRole('dialog', { name: 'My Profile' })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'My Profile' })).toBeNull();
  });

  it('My profile in the My account menu opens it too', () => {
    render(<AppShell>content</AppShell>);
    const trigger = screen.getByRole('button', { name: 'My account menu' });
    fireEvent.click(trigger);
    const panel = document.getElementById(trigger.getAttribute('aria-controls')!) as HTMLElement;
    fireEvent.click(within(panel).getByRole('button', { name: 'My profile' }));
    expect(screen.getByRole('dialog', { name: 'My Profile' })).toBeInTheDocument();
  });
});
