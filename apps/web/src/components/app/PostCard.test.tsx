import { fireEvent, render, screen, within } from '@testing-library/react';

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
  author: { displayName: 'Asha Rao', avatarUrl: null },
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

describe('PostCard: Edit Project, only for the post’s own author', () => {
  it('is shown to the author with the editor link, and never to anyone else', () => {
    const other = card({});
    expect(screen.queryByRole('link', { name: /Edit Project/ })).toBeNull();
    other.unmount();

    const own = card({ mine: true });
    const edit = screen.getByRole('link', { name: 'Edit Project' });
    expect(edit).toHaveAttribute('href', '/create?draft=p1');
    // The tags keep their place; the button sits at the right of the row.
    expect(within(edit.closest('div') as HTMLElement).getByRole('list', { name: 'Tags' })).toBeInTheDocument();
    own.unmount();

    // The server's explicit "not yours" hides it the same way.
    card({ mine: false });
    expect(screen.queryByRole('link', { name: /Edit Project/ })).toBeNull();
  });
});

describe('PostCard: the left profile drawer', () => {
  const project: Partial<FeedPost> = {
    postType: 'ug_stem_project',
    mine: true,
    author: {
      displayName: 'Asha Rao',
      avatarUrl: null,
      profile: {
        username: 'asha.r',
        bio: 'Builds soil sensors for small farms.',
        location: 'Patna',
        skills: ['IoC', 'LoRaWAN'],
        portfolioUrl: 'https://asha.example',
        socialLinks: { linkedin: 'https://linkedin.com/in/asha' },
        roles: ['Student & Researcher'],
        institution: 'IIT Patna',
        verified: false,
      },
    },
    details: {
      institution: 'IIT Patna',
      domain: 'Agriculture and drone systems',
      mentor: 'Dr. K. Venkataraman (IISc)',
      projectStatus: 'Prototype',
      ip: 'Open source',
      teamMembers: 'Rohan Sharma (Mechatronics, IIT Patna), Vikram Malhotra',
    },
  };

  it('opens from the author block straight into the author’s full profile (Case A)', () => {
    card(project);
    // Nothing is open until the author's avatar / profile is clicked.
    expect(screen.queryByRole('dialog', { name: 'Author profile' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'About Asha Rao' }));
    const drawer = screen.getByRole('dialog', { name: 'Author profile' });

    // Identity: name, the role the person picked, handle and location.
    expect(within(drawer).getByText('Asha Rao')).toBeInTheDocument();
    expect(within(drawer).getByText('Student & Researcher')).toBeInTheDocument();
    expect(within(drawer).getByText('@asha.r · Patna')).toBeInTheDocument();

    // The full profile itself: bio, affiliation, skills and the links.
    expect(within(drawer).getByText('Builds soil sensors for small farms.')).toBeInTheDocument();
    expect(within(drawer).getByText('IIT Patna')).toBeInTheDocument();
    expect(within(drawer).getByText('LoRaWAN')).toBeInTheDocument();
    expect(within(drawer).getByRole('link', { name: /LinkedIn/ })).toHaveAttribute(
      'href',
      'https://linkedin.com/in/asha',
    );
    // Case A is the profile alone - the team belongs to the Team Project badge.
    expect(within(drawer).queryByText('Team members')).toBeNull();

    // The ✕ closes it…
    fireEvent.click(screen.getByRole('button', { name: 'Close profile panel' }));
    expect(screen.queryByRole('dialog', { name: 'Author profile' })).toBeNull();

    // …and so does Esc.
    fireEvent.click(screen.getByRole('button', { name: 'About Asha Rao' }));
    expect(screen.getByRole('dialog', { name: 'Author profile' })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Author profile' })).toBeNull();
  });

  it('opens a several-member team as stacked cards, then a member’s profile with Back (Case B)', () => {
    card(project);
    fireEvent.click(screen.getByRole('button', { name: /Team Project: Rohan Sharma, Vikram Malhotra/ }));
    const list = screen.getByRole('dialog', { name: 'Team members' });

    // One stacked compact card per member: initials, name, project role.
    const members = within(list).getAllByRole('listitem');
    expect(members).toHaveLength(2);
    expect(members[0]).toHaveTextContent('Rohan Sharma');
    expect(members[0]).toHaveTextContent('Mechatronics, IIT Patna'); // the role keeps its inner comma
    expect(members[1]).toHaveTextContent('Vikram Malhotra');
    expect(members[1]).toHaveTextContent('Team member'); // no role saved → the default tag

    // A member card opens that member's full profile inside the drawer…
    fireEvent.click(within(list).getByRole('button', { name: 'View profile of Rohan Sharma' }));
    const profile = screen.getByRole('dialog', { name: 'Team member profile' });
    expect(within(profile).getByText('Rohan Sharma')).toBeInTheDocument();
    expect(within(profile).getByText('Mechatronics, IIT Patna')).toBeInTheDocument();

    // …and Back returns to the stacked member list.
    fireEvent.click(screen.getByRole('button', { name: 'Back to previous view' }));
    expect(screen.getByRole('dialog', { name: 'Team members' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Team member profile' })).toBeNull();
  });

  it('takes a single-member team straight to that member’s profile (Case B, one member)', () => {
    card({ ...project, details: { ...project.details, teamMembers: 'Rohan Sharma (Mechatronics)' } });
    fireEvent.click(screen.getByRole('button', { name: /Team Project: Rohan Sharma/ }));
    const profile = screen.getByRole('dialog', { name: 'Team member profile' });
    expect(within(profile).getByText('Rohan Sharma')).toBeInTheDocument();
    expect(within(profile).getByText('Mechatronics')).toBeInTheDocument();

    // Back from there walks to the author's profile, never a dead end.
    fireEvent.click(screen.getByRole('button', { name: 'Back to previous view' }));
    expect(screen.getByRole('dialog', { name: 'Author profile' })).toBeInTheDocument();
  });

  it('shows the author without any team badge or section when the post carries no team', () => {
    card({ details: {} });
    expect(screen.queryByRole('button', { name: /Team Project/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'About Asha Rao' }));
    const drawer = screen.getByRole('dialog', { name: 'Author profile' });
    expect(within(drawer).getByText('Asha Rao')).toBeInTheDocument();
    expect(within(drawer).getByText('No bio shared yet.')).toBeInTheDocument();
    expect(within(drawer).queryByText('Team members')).toBeNull();
    expect(within(drawer).queryAllByRole('listitem')).toHaveLength(0);
  });
});

describe('PostCard: the mentor pill and the Team Project badge', () => {
  const teamPost: Partial<FeedPost> = {
    postType: 'ug_stem_project',
    details: {
      institution: 'IIT Patna',
      domain: 'Agriculture and drone systems',
      mentor: 'Dr. K. Venkataraman (IISc)',
      projectStatus: 'Prototype',
      teamMembers: 'Rohan Sharma (Mechatronics), Vikram Malhotra',
    },
  };

  it('puts the mentor pill on the left and the Team Project badge on the right of one row', () => {
    card(teamPost);
    const badge = screen.getByRole('button', { name: /Team Project: Rohan Sharma, Vikram Malhotra/ });
    const mentor = screen.getByText('Mentor:');
    expect(mentor).toBeInTheDocument();

    // Same row: the mentor pill first (left), the badge last (right).
    const row = badge.parentElement as HTMLElement;
    expect(row).toContainElement(mentor);
    expect(row.firstElementChild).toHaveTextContent('Mentor:');
    expect(row.lastElementChild).toBe(badge);

    // The strip no longer repeats the mentor the pill already prints.
    expect(screen.getAllByText(/Venkataraman/)).toHaveLength(1);
  });

  it('says Guide for a guided project', () => {
    card({ postType: 'pg_project', details: { guide: 'Prof. A. Nair', teamMembers: 'Ravi Kumar (CS)' } });
    expect(screen.getByText('Guide:')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Team Project: Ravi Kumar/ })).toBeInTheDocument();
  });

  it('prints no row at all when there is neither mentor nor team', () => {
    const job = card({ postType: 'job_opening', details: { company: 'Acme' } });
    expect(screen.queryByText(/Mentor:/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Team Project/ })).toBeNull();
    job.unmount();

    // A hackathon has team size, not a team list: still no badge.
    card({ details: { teamSize: '2–4' } });
    expect(screen.queryByRole('button', { name: /Team Project/ })).toBeNull();
  });
});

describe('PostCard: the five-tab workspace', () => {
  it('carries the five prototype tabs, defaulting to Public Reviews with its observation input', () => {
    card({});
    const tablist = screen.getByRole('tablist', { name: 'Project workspace' });
    const tabs = within(tablist).getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      '💬 Public Reviews',
      '🔒 Team Live Chat',
      '📝 Research Blogs',
      '📁 Code & Document Hub',
      '📣 Share & Promote',
    ]);
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');

    // The default panel is Public Reviews, with its input field.
    expect(screen.getByRole('textbox', { name: 'Post a peer review observation' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send review' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Type team sync updates' })).toBeNull();
  });

  it('switches the panel below on click and keeps what each panel was given', () => {
    card({});
    const type = 'Crisp RF budget for the array.';

    fireEvent.click(screen.getByRole('tab', { name: /Team Live Chat/ }));
    expect(screen.getByRole('tab', { name: /Team Live Chat/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /Public Reviews/ })).toHaveAttribute('aria-selected', 'false');
    expect(screen.queryByRole('textbox', { name: 'Post a peer review observation' })).toBeNull();
    fireEvent.change(screen.getByRole('textbox', { name: 'Type team sync updates' }), {
      target: { value: 'Motor drivers arrived.' },
    });

    // Back to Public Reviews: the chat kept its text, the input is back.
    fireEvent.click(screen.getByRole('tab', { name: /Public Reviews/ }));
    expect(screen.queryByRole('textbox', { name: 'Type team sync updates' })).toBeNull();
    fireEvent.change(screen.getByRole('textbox', { name: 'Post a peer review observation' }), {
      target: { value: type },
    });

    fireEvent.click(screen.getByRole('tab', { name: /Team Live Chat/ }));
    expect(screen.getByRole('textbox', { name: 'Type team sync updates' })).toHaveValue('Motor drivers arrived.');
    fireEvent.click(screen.getByRole('tab', { name: /Public Reviews/ }));
    expect(screen.getByRole('textbox', { name: 'Post a peer review observation' })).toHaveValue(type);

    // An observation is sent from the one input and listed above it.
    fireEvent.click(screen.getByRole('button', { name: 'Send review' }));
    const sent = screen.getByText('Crisp RF budget for the array.');
    expect(sent.closest('li')).toHaveTextContent('You:');
    expect(screen.getByRole('textbox', { name: 'Post a peer review observation' })).toHaveValue('');
  });
});
