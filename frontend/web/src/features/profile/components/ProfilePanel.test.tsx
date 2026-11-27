import { fireEvent, render, screen, within } from '@testing-library/react';

import AppShell from '../../../shared/layout/AppShell';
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
  coverUrl: 'preset:saffron',
  personas: ['Student'],
  education: [
    { institution: 'IIT Patna', level: 'Bachelor', degree: 'B.Tech Mechatronics', grade: '', start: { month: '8', year: '2022' }, end: { month: '5', year: '2026' }, current: false },
    { institution: 'KV Kankarbagh', level: 'Higher secondary', degree: '', grade: '', start: { month: '4', year: '2018' }, end: { month: '3', year: '2022' }, current: false },
  ],
  experience: [
    { organisation: 'IIT Patna Agritech Lab', jobTitle: 'Robotics Intern', start: { month: '1', year: '2026' }, end: emptyMonth, current: true },
  ],
  skills: ['ROS2'],
  certifications: [
    { name: 'AWS Cloud Practitioner', issuer: 'Amazon Web Services', year: '2025', credentialUrl: 'https://aws.amazon.com/verify/abc' },
    { name: 'NPTEL Python', issuer: 'IIT Madras', year: '', credentialUrl: '' },
  ],
  languages: [],
  linkedin: '',
  portfolio: '',
};

// The panel draws placeholder shapes while the profile is still being read, so
// the mock has to be able to say "still loading" as well as "loaded".
const mockUseMe = jest.fn<{ me: typeof me | null; error: string | null }, []>(() => ({ me, error: null }));
jest.mock('../../../shared/session/useMe', () => ({ useMe: () => mockUseMe() }));
jest.mock('@/features/identity/components/account/AccountSections', () => ({
  useAccountDetails: () => ({ fullName: 'Abhishek Patel', emailVerified: true, verified: true }),
  ResumeCard: () => <section aria-label="Resume">resume card</section>,
}));
const mockFetchActivity = jest.fn();
jest.mock('@/features/profile/api/activity', () => ({
  ...jest.requireActual('@/features/profile/api/activity'),
  fetchActivity: (...args: unknown[]) => mockFetchActivity(...args),
}));

// Unless a test says otherwise, the person has no activity yet.
beforeEach(() => {
  mockFetchActivity.mockReset().mockResolvedValue([]);
  mockUseMe.mockReset().mockReturnValue({ me, error: null });
  // Visibility switches live in localStorage; every test starts neutral.
  window.localStorage.clear();
});

describe('Profile panel', () => {
  it('shows the name, headline, about text and a cover picker instead of a profile-wide Edit', () => {
    render(<ProfilePanel />);
    expect(screen.getByRole('heading', { name: /Abhishek Patel/ })).toBeInTheDocument();
    expect(screen.getByLabelText('Verified')).toBeInTheDocument();
    // The export previews also print the headline, so look in the profile card itself.
    const workingTag = within(screen.getByRole('region', { name: 'Profile' })).getByText(/Robotics Intern/);
    expect(workingTag).toBeInTheDocument();
    expect(workingTag).toHaveClass('truncate');
    expect(workingTag).toHaveAttribute('title');
    expect(workingTag.getAttribute('title')).toMatch(/Robotics Intern/);
    expect(screen.getByText(/lightweight electronic telemetry/)).toBeInTheDocument();
    // The cover's own picker changes the cover picture; the profile-wide
    // editor is only launched from Settings' profile card.
    expect(screen.queryByRole('button', { name: /Edit Profile/ })).toBeNull();
    expect(screen.getByRole('button', { name: /cover/i })).toBeInTheDocument();
    for (const name of ['Edit about me', 'Edit education', 'Edit work experience', 'Edit certifications', 'Edit skills and links'] as const) {
      expect(screen.getAllByRole('button', { name }).length).toBeGreaterThanOrEqual(1);
    }
    expect(screen.queryByRole('link', { name: /edit/i })).toBeNull();
  });

  it('lists education and work in their own cards, newest first in each', () => {
    render(<ProfilePanel />);
    const education = within(screen.getByRole('region', { name: 'Education' })).getAllByRole('listitem');
    expect(education.map((li) => li.textContent)).toEqual([
      expect.stringContaining('B.Tech Mechatronics'),
      expect.stringContaining('Higher secondary'),
    ]);
    const work = within(screen.getByRole('region', { name: 'Work Experience' })).getAllByRole('listitem');
    expect(work.map((li) => li.textContent)).toEqual([expect.stringContaining('Robotics Intern')]);
  });

  it('shows the cover picked on the feed, and keeps the resume card in the panel', () => {
    render(<ProfilePanel />);
    expect(screen.getByTestId('panel-cover').getAttribute('style')).toContain('gradient');
    expect(screen.getByTestId('panel-cover').getAttribute('style')).toContain('#FF9933');
    expect(screen.getByRole('region', { name: 'Resume' })).toBeInTheDocument();
  });

  it('lists the certifications with who issued them, and links only the ones that have a credential', () => {
    render(<ProfilePanel />);
    const card = screen.getByRole('region', { name: 'Certifications' });
    expect(within(card).getByText('AWS Cloud Practitioner')).toBeInTheDocument();
    expect(within(card).getByText('Amazon Web Services · 2025')).toBeInTheDocument();
    expect(within(card).getByText('IIT Madras')).toBeInTheDocument();
    const links = within(card).getAllByRole('link', { name: 'View credential' });
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute('href', 'https://aws.amazon.com/verify/abc');
    expect(links[0]).toHaveAttribute('rel', expect.stringContaining('noopener'));
  });

  it('opens the editor straight on a section from that card’s own Edit button', () => {
    const heard: unknown[] = [];
    const listen = (e: Event) => heard.push((e as CustomEvent<string>).detail);
    window.addEventListener('iihub:edit-profile', listen);
    render(<ProfilePanel />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit education' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Edit skills and links' })[0]);
    expect(heard).toEqual(['education', 'skills']);
    window.removeEventListener('iihub:edit-profile', listen);
  });

  describe('while the profile is still loading', () => {
    it('draws placeholder shapes instead of the empty-state wording', () => {
      mockUseMe.mockReturnValue({ me: null, error: null });
      render(<ProfilePanel />);

      // The empty-state wording would read as "you have nothing here yet".
      expect(screen.queryByText('Tell people who you are and what you build.')).toBeNull();
      expect(screen.queryByText('Nothing here yet —')).toBeNull();
      expect(screen.queryByText(/Your profile$/)).toBeNull();

      // The shapes are there instead, and they are hidden from screen readers
      // (the real text arrives later).
      const shapes = Array.from(document.querySelectorAll('[data-skeleton="line"]'));
      expect(shapes.length).toBeGreaterThan(0);
      for (const shape of shapes) expect(shape).toHaveAttribute('aria-hidden', 'true');
    });

    it('still shows the section cards, so the panel does not change shape', () => {
      mockUseMe.mockReturnValue({ me: null, error: null });
      render(<ProfilePanel />);
      expect(screen.getByRole('region', { name: 'Profile' })).toBeInTheDocument();
      expect(screen.getByRole('region', { name: 'Education' })).toBeInTheDocument();
      expect(screen.getByRole('region', { name: 'Work Experience' })).toBeInTheDocument();
    });
  });

  describe('section visibility (privacy)', () => {
    const store = 'iihub:profile:section-visibility';
    const setState = (partial: Record<string, boolean>) =>
      window.localStorage.setItem(
        store,
        JSON.stringify({ about: true, skills: true, education: true, experience: true, certifications: true, ...partial }),
      );

    it('shows the owner every section, each marked Public or Hidden', () => {
      setState({ about: false, certifications: false });
      render(<ProfilePanel />);
      expect(screen.getAllByText('Hidden')).toHaveLength(2);
      expect(screen.getAllByText('Public')).toHaveLength(3);
      // The owner still sees the sections they hid.
      expect(screen.getByRole('region', { name: 'Certifications' })).toBeInTheDocument();
      expect(screen.getByText(/lightweight electronic telemetry/)).toBeInTheDocument();
    });

    it("renders only the public sections on anyone else's profile view", () => {
      setState({ skills: false, education: false });
      render(<ProfilePanel isOwner={false} />);
      expect(screen.queryByRole('region', { name: 'Education' })).toBeNull();
      expect(screen.queryByRole('region', { name: 'Skills' })).toBeNull();
      expect(screen.queryByRole('region', { name: 'Links' })).toBeNull();
      expect(screen.getByRole('region', { name: 'Work Experience' })).toBeInTheDocument();
      expect(screen.getByRole('region', { name: 'Certifications' })).toBeInTheDocument();
      // No privacy pills on someone else's profile.
      expect(screen.queryByText('Hidden')).toBeNull();
      expect(screen.queryByText('Public')).toBeNull();
    });

    it('defaults every section to public', () => {
      render(<ProfilePanel />);
      expect(screen.getAllByText('Public')).toHaveLength(5);
      expect(screen.queryByText('Hidden')).toBeNull();
    });
  });

  describe("Activity: the owner's own log, hidden from everyone else", () => {
    const recent = new Date(Date.now() - 2 * 3600 * 1000).toISOString();

    beforeEach(() => {
      mockFetchActivity.mockReset().mockResolvedValue([
        { kind: 'published', postId: 'p1', title: 'Soil rover', postType: 'ug_stem_project', at: recent },
        { kind: 'liked', postId: 'p2', title: null, postType: 'hackathon', at: recent },
        { kind: 'commented', postId: 'p3', title: 'Drone swarm', postType: 'thesis', at: recent },
      ]);
    });

    it('lists what the person did, newest first, linking to each post, and is not a credit ledger', async () => {
      render(<ProfilePanel />);
      const section = await screen.findByRole('region', { name: /Activity/ });
      expect(await within(section).findByRole('link', { name: 'Soil rover' })).toHaveAttribute('href', '/post/p1');
      expect(within(section).getByText(/Published/)).toBeInTheDocument();
      // A post with no title is named by its type.
      expect(within(section).getByRole('link', { name: 'Hackathon' })).toHaveAttribute('href', '/post/p2');
      expect(within(section).getByText(/Reviewed/)).toBeInTheDocument();
      expect(within(section).getByText('Only you can see this')).toBeInTheDocument();
      expect(screen.queryByText(/Ledger/i)).toBeNull();
      expect(screen.queryByText(/Credit balance/i)).toBeNull();
    });

    it('says so when there is nothing yet, and when it cannot be read', async () => {
      mockFetchActivity.mockResolvedValueOnce([]);
      const first = render(<ProfilePanel />);
      expect(await screen.findByText(/Nothing yet/)).toBeInTheDocument();
      first.unmount();

      mockFetchActivity.mockResolvedValueOnce(null);
      render(<ProfilePanel />);
      expect(await screen.findByRole('alert')).toHaveTextContent('Your activity could not be loaded.');
    });

    it('does not show the section, or even ask for it, on anyone else\'s profile', () => {
      render(<ProfilePanel isOwner={false} />);
      expect(screen.queryByRole('region', { name: /Activity/ })).toBeNull();
      expect(screen.queryByText('Only you can see this')).toBeNull();
      expect(mockFetchActivity).not.toHaveBeenCalled();
    });
  });
});

describe('Edit entry points', () => {
  it('the card Edit buttons ask the editor to open on their section; no profile-wide Edit exists', () => {
    const heard: unknown[] = [];
    const listen = (e: Event) => heard.push((e as CustomEvent<string>).detail);
    window.addEventListener('iihub:edit-profile', listen);
    render(<ProfilePanel />);

    fireEvent.click(screen.getByRole('button', { name: 'Edit about me' }));
    // A section hint: the editor shows only that section.
    expect(heard).toEqual(['about']);
    window.removeEventListener('iihub:edit-profile', listen);
  });

  it('the cover picker changes the cover, not the profile sections', () => {
    const heard: unknown[] = [];
    const listen = (e: Event) => heard.push((e as CustomEvent<string>).detail);
    window.addEventListener('iihub:edit-profile', listen);
    render(<ProfilePanel />);

    fireEvent.click(screen.getByRole('button', { name: 'Change cover' }));
    // The cover picker opened - no edit-profile event was sent at all.
    expect(heard).toEqual([]);
    expect(screen.getByRole('dialog', { name: 'Change cover' })).toBeInTheDocument();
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
