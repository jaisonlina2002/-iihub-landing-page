import { render, screen, within } from '@testing-library/react';

import type { FeedPost } from '@/lib/api/feed';

import PostCard from './PostCard';

const base: FeedPost = {
  id: 'p1',
  postType: 'hackathon',
  accountType: 'individual',
  title: 'AgriTech Sprint',
  excerpt: 'A 24-hour build sprint.',
  tags: ['agri', 'iot'],
  publishedAt: '2026-10-30T10:00:00.000Z',
  author: { displayName: 'Asha Rao', avatarUrl: null, logoUrl: null, verified: false },
  details: {},
    stats: { likes: 0, comments: 0, reshares: 0, liked: false, reshared: false },
};

const card = (overrides: Partial<FeedPost>) => render(<PostCard post={{ ...base, ...overrides }} />);

describe('PostCard: a published post drawn by its type', () => {
  it('draws a hackathon with its prize, start date and team size, and a Register button', () => {
    card({
      details: {
        mode: 'Hybrid',
        prize: '5,00,000',
        startDate: '2026-12-01',
        teamSize: '2–4',
        organiser: 'IIT Madras',
        venue: 'Chennai',
        registerBy: '2099-01-10',
        registerLink: 'https://hack.example/register',
      },
    });
    expect(screen.getByText('Hybrid')).toBeInTheDocument();
    expect(screen.getByText('Prize pool: ₹5,00,000')).toBeInTheDocument();
    for (const text of [/1 Dec 2026/, /2–4/, /Chennai/, /IIT Madras/]) expect(screen.getAllByText(text).length).toBeGreaterThan(0);
    expect(screen.getByText('Register by')).toBeInTheDocument();
    expect(screen.getByText('10 Jan 2099')).toBeInTheDocument();
    const register = screen.getByRole('link', { name: /^Register/ });
    expect(register).toHaveAttribute('href', 'https://hack.example/register');
    expect(register).toHaveAttribute('target', '_blank');
    expect(register).toHaveAttribute('rel', 'noopener noreferrer');
    // The title opens the detail view.
    expect(screen.getByRole('link', { name: 'AgriTech Sprint' })).toHaveAttribute('href', '/post/p1');
  });

  it('draws an internship with a stipend, a duration and an Apply button, not a hackathon layout', () => {
    card({
      postType: 'internship_opening',
      title: 'EV Battery Intern',
      details: {
        company: 'Acme',
        duration: '6 months',
        stipend: '35000',
        workMode: 'On-site',
        location: 'Bengaluru',
        skills: 'STM32, ROS2',
        applyLink: 'https://acme.example/apply',
      },
    });
    expect(screen.getByText('Monthly stipend')).toBeInTheDocument();
    expect(screen.getByText('₹35,000')).toBeInTheDocument();
    expect(screen.getByText('6 months')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Apply now/ })).toHaveAttribute('href', 'https://acme.example/apply');
    expect(screen.queryByText('Prize pool')).toBeNull();
    expect(screen.queryByRole('link', { name: /^Register/ })).toBeNull();
  });

  it('draws a thesis with its university, supervisor and defence date', () => {
    card({
      postType: 'thesis',
      details: { degree: 'Doctoral (PhD)', university: 'IIT KGP', supervisor: 'Dr R', defenceDate: '2026-05-10', archive: 'https://shodhganga.example/1' },
    });
    expect(screen.getByText('Thesis: Doctoral (PhD)')).toBeInTheDocument();
    expect(screen.getByText(/IIT KGP/)).toBeInTheDocument();
    expect(screen.getByText(/10 May 2026/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Read thesis/ })).toBeInTheDocument();
  });

  it('shows a passed deadline as closed', () => {
    card({ postType: 'funding_opportunity', details: { fundingType: 'Grant', grantSize: '10 – 50 lakh', deadline: '2020-01-01' } });
    expect(screen.getByText('Apply by')).toBeInTheDocument();
    expect(screen.getByText('1 Jan 2020 (closed)')).toBeInTheDocument();
  });

  it('keeps the frame the same for every type: author, date, title, excerpt and tags', () => {
    card({ postType: 'lab_resource', details: {} });
    const article = screen.getByTestId('feed-post');
    expect(within(article).getByText('Asha Rao')).toBeInTheDocument();
    expect(within(article).getByText('AgriTech Sprint')).toBeInTheDocument();
    expect(within(article).getByText('A 24-hour build sprint.')).toBeInTheDocument();
    expect(within(article).getByRole('list', { name: 'Tags' })).toHaveTextContent('#agri');
    // No fields, no stat tiles, no button: nothing is invented.
    expect(within(article).queryAllByRole('definition')).toHaveLength(0);
    // Only the card's own links: the title (opens the post) and Comment.
    expect(within(article).getAllByRole('link').map((l) => l.getAttribute('href'))).toEqual(['/post/p1', '/post/p1#comments']);
  });

  it('never makes a button from a link that is not http(s)', () => {
    card({ details: { registerLink: 'javascript:alert(1)' } });
    expect(screen.queryByRole('link', { name: /Register/ })).toBeNull();
  });

  it('draws a venture with its stage stepper, the current stage marked', () => {
    card({ postType: 'startup_venture', details: { productStage: 'Pilot', funding: 'Seed', team: '9', location: 'Pune' } });
    const steps = within(screen.getByRole('list', { name: 'Stage' })).getAllByRole('listitem');
    expect(steps.map((s) => s.textContent)).toEqual(['Alpha', 'Pilot', 'Commercial']);
    expect(steps[1]).toHaveAttribute('aria-current', 'step');
  });

  it('draws a thesis as a check list and a job as plain rows, not the same box', () => {
    const thesis = card({ postType: 'thesis', details: { degree: 'Doctoral (PhD)', university: 'IIT KGP', supervisor: 'Dr R', defenceDate: '2026-05-10' } });
    expect(thesis.container.querySelectorAll('li svg').length).toBeGreaterThan(0);
    thesis.unmount();

    const job = card({ postType: 'job_opening', details: { company: 'Acme', department: 'Eng', experience: '1–3 years', employment: 'Full-time', workMode: 'Remote' } });
    expect(job.container.querySelectorAll('li svg')).toHaveLength(0);
    expect(screen.getByText(/^Department/)).toBeInTheDocument();
  });

  it('copes with an unknown type', () => {
    card({ postType: 'made_up_type', details: { x: 'y' } });
    expect(screen.getByText('AgriTech Sprint')).toBeInTheDocument();
  });
});

describe("PostCard: the verified tick and the logo are the server's facts", () => {
  const orgPost = (author: Partial<FeedPost['author']>): Partial<FeedPost> => ({
    accountType: 'organization',
    author: { displayName: 'Acme Labs', avatarUrl: null, logoUrl: null, verified: false, ...author },
  });

  it('draws the tick and "Domain verified" only when the body is verified', () => {
    card(orgPost({ verified: true }));
    expect(screen.getByTitle('Verified Entity')).toBeInTheDocument();
    expect(screen.getByText('Domain verified')).toBeInTheDocument();
  });

  it('never draws them for an unverified organisation — account type alone proves nothing', () => {
    card(orgPost({ verified: false }));
    expect(screen.queryByTitle('Verified Entity')).toBeNull();
    expect(screen.queryByText('Domain verified')).toBeNull();
    // Still an organisation: the Connect offer is about entity-ness, not verification.
    expect(screen.getByText('Connect')).toBeInTheDocument();
  });

  it('never draws them for a person either', () => {
    card({ accountType: 'individual', author: { displayName: 'Asha Rao', avatarUrl: null, logoUrl: null, verified: false } });
    expect(screen.queryByTitle('Verified Entity')).toBeNull();
    expect(screen.queryByText('Domain verified')).toBeNull();
    expect(screen.queryByText('Connect')).toBeNull();
  });

  it("shows the body logo when it has one, instead of a person's avatar slot", () => {
    const { container } = card(orgPost({ logoUrl: 'https://cdn.test/acme.png' }));
    expect(container.querySelector('img')).toHaveAttribute('src', 'https://cdn.test/acme.png');
  });

  it("falls back to the avatar when there is no logo (a person's picture)", () => {
    const { container } = card({
      accountType: 'individual',
      author: { displayName: 'Asha Rao', avatarUrl: 'https://cdn.test/asha.png', logoUrl: null, verified: false },
    });
    expect(container.querySelector('img')).toHaveAttribute('src', 'https://cdn.test/asha.png');
  });
});
