import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import type { FeedPost } from '@/features/feed/api/feed';

import PostCard from './PostCard';

const addComment = jest.fn();
const fetchComments = jest.fn();
const fetchCommentPage = jest.fn();
const fetchReplies = jest.fn().mockResolvedValue({ comments: [], nextCursor: null });
const setLike = jest.fn();
const fetchPostDetail = jest.fn();
const applyWithDetails = jest.fn().mockResolvedValue({ applied: true, alreadyApplied: false });
jest.mock('@/features/feed/api/engagement', () => ({
  ...jest.requireActual('@/features/feed/api/engagement'),
  fetchPostDetail: (...a: unknown[]) => fetchPostDetail(...a),
  addComment: (...a: unknown[]) => addComment(...a),
  fetchComments: (...a: unknown[]) => fetchComments(...a),
  fetchCommentPage: (...a: unknown[]) => fetchCommentPage(...a),
  fetchReplies: (...a: unknown[]) => fetchReplies(...a),
  setLike: (...a: unknown[]) => setLike(...a),
  applyWithDetails: (...a: unknown[]) => applyWithDetails(...a),
}));

const saved = (body: string, mine = true, name = 'Asha Rao') => ({
  id: 'c1',
  body,
  createdAt: '2026-11-07T06:00:00.000Z',
  author: { displayName: name, avatarUrl: null, username: 'asha.rao' },
  mine,

  parentId: null,
  rootId: null,
  replyCount: 0,
  replyTo: null,
  mentions: [],
  deleted: false,
});

const base: FeedPost = {
  id: 'p1',
  postType: 'hackathon',
  accountType: 'individual',
  title: 'AgriTech Sprint',
  excerpt: 'A 24-hour build sprint.',
  tags: ['agri', 'iot'],
  publishedAt: '2026-10-30T10:00:00.000Z',
  author: { displayName: 'Asha Rao', avatarUrl: null, username: 'asha.rao', logoUrl: null, verified: false },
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

  it('shows every filled field of a Problem Statement post in the feed', () => {
    card({
      postType: 'problem_statement',
      title: 'Low-cost water quality sensing',
      details: {
        sponsor: 'Acme Labs',
        domain: 'Water and sanitation',
        constraints: 'Under 500 g and 5 W power',
        criteria: 'Accuracy above 90% on field samples',
        bounty: '200000',
        deadline: '2026-12-31',
      },
    });
    expect(screen.getByText('Technical constraints')).toBeInTheDocument();
    expect(screen.getByText('Under 500 g and 5 W power')).toBeInTheDocument();
    expect(screen.getByText('Evaluation criteria')).toBeInTheDocument();
    expect(screen.getByText('Accuracy above 90% on field samples')).toBeInTheDocument();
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
      // The card's own link is the title (the post) alone: the jump link out
      // to the full discussion is gone with the post popup. The author's
      // name is not a link any more: it opens the LEFT profile drawer, like
      // the picture next to it.
      expect(within(article).getAllByRole('link').map((l) => l.getAttribute('href'))).toEqual([
        '/post/p1',
      ]);
      expect(within(article).getByRole('button', { name: 'Asha Rao' })).toBeInTheDocument();
  });

  it('never makes a button from a link that is not http(s)', () => {
    card({ details: { registerLink: 'javascript:alert(1)' } });
    expect(screen.queryByRole('link', { name: /Register/ })).toBeNull();
  });

  it('draws a venture with its stage stepper, the current stage marked', () => {
    card({ postType: 'startup_venture', details: { projectStage: 'Pilot', funding: 'Seed', team: '9', location: 'Pune' } });
    const steps = within(screen.getByRole('list', { name: 'Stage' })).getAllByRole('listitem');
    expect(steps.map((s) => s.textContent)).toEqual(['Development', 'Alpha', 'Beta', 'Pilot', 'Launched']);
    expect(steps[3]).toHaveAttribute('aria-current', 'step');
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

describe('PostCard: post options (Edit, Delete Post), only for the post’s own author', () => {
  it('is shown to the author, and never to anyone else', () => {
    const other = card({});
    expect(screen.queryByRole('button', { name: 'Post options' })).toBeNull();
    expect(screen.queryByRole('link', { name: /Edit/ })).toBeNull();
    other.unmount();

    const own = card({ mine: true });
    fireEvent.click(screen.getByRole('button', { name: 'Post options' }));
    // Role-neutral wording: "Edit", never "Edit Project".
    expect(screen.getByRole('menuitem', { name: 'Edit' })).toHaveAttribute('href', '/create?draft=p1');
    expect(screen.getByRole('menuitem', { name: 'Delete Post' })).toBeInTheDocument();
    expect(screen.queryByText('Edit Project')).toBeNull();
    own.unmount();

    // The server's explicit "not yours" hides it the same way.
    card({ mine: false });
    expect(screen.queryByRole('button', { name: 'Post options' })).toBeNull();
  });
});

describe('PostCard: the left profile drawer', () => {
  const project: Partial<FeedPost> = {
    postType: 'ug_stem_project',
    // Someone else's post: the Case A / Case B card fixture exercises the
    // author drawer, which only shows the limited public-details view.
    mine: false,
    author: {
      displayName: 'Asha Rao',
      avatarUrl: null,
      username: 'asha.rao',
      logoUrl: null,
      verified: false,
      profile: {
        username: 'asha.r',
        bio: 'Builds soil sensors for small farms.',
        location: 'Patna',
        skills: ['IoC', 'LoRaWAN'],
        id: 'u-asha',
        portfolioUrl: 'https://asha.example',
        socialLinks: { linkedin: 'https://linkedin.com/in/asha' },
        roles: ['Student & Researcher'],
        institution: 'IIT Patna',
        verified: false,
        education: [],
        experience: [],
        certifications: [],
      },
    },
    details: {
      institution: 'IIT Patna',
      domain: 'Agriculture and drone systems',
      mentor: 'Dr. K. Venkataraman (IISc)',
      projectStage: 'Prototype',
      ip: 'Open source',
      teamMembers: 'Rohan Sharma (Mechatronics, IIT Patna), Vikram Malhotra',
    },
  };

  it("opens from the author block into the same profile drawer, details only (Case A)", () => {
    card(project);
    // Nothing is open until the author's avatar / profile is clicked.
    expect(screen.queryByRole('dialog', { name: "Asha Rao's profile" })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'About Asha Rao' }));
    const drawer = screen.getByRole('dialog', { name: "Asha Rao's profile" });

    // Identity: name, the role the person picked, handle and location with icons.
    expect(within(drawer).getByText('Asha Rao')).toBeInTheDocument();
    expect(within(drawer).getByText('Student & Researcher')).toBeInTheDocument();
    expect(within(drawer).getByText('asha.r')).toBeInTheDocument();
    expect(within(drawer).getByText('Patna')).toBeInTheDocument();

    // The public details: bio, handle, skills and the links. The institution
    // is the headline's fallback only - with a role picked, it is not shown.
    expect(within(drawer).getByText('Builds soil sensors for small farms.')).toBeInTheDocument();
    expect(within(drawer).queryByText('IIT Patna')).toBeNull();
    expect(within(drawer).getByText('LoRaWAN')).toBeInTheDocument();
    expect(within(drawer).getByRole('link', { name: /LinkedIn/ })).toHaveAttribute(
      'href',
      'https://linkedin.com/in/asha',
    );
    // The owner's private cards are never here: no Resume copilot, no
    // activity log, and no edit buttons on someone else's profile.
    expect(within(drawer).queryByText('Resume')).toBeNull();
    expect(within(drawer).queryByText('Activity log')).toBeNull();
    // Case A is the profile alone - the team belongs to the Team Project badge.
    expect(within(drawer).queryByText('Team members')).toBeNull();

    // The ✕ closes it…
    fireEvent.click(screen.getByRole('button', { name: 'Close profile panel' }));
    expect(screen.queryByRole('dialog', { name: "Asha Rao's profile" })).toBeNull();

    // …and so does Esc.
    fireEvent.click(screen.getByRole('button', { name: 'About Asha Rao' }));
    expect(screen.getByRole('dialog', { name: "Asha Rao's profile" })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: "Asha Rao's profile" })).toBeNull();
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
    const drawer = screen.getByRole('dialog', { name: "Asha Rao's profile" });
    expect(within(drawer).getByText('Asha Rao')).toBeInTheDocument();
    expect(within(drawer).getByText('No about text shared yet.')).toBeInTheDocument();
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
      projectStage: 'Prototype',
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
    card({
      postType: 'pg_project',
      details: {
        guide: JSON.stringify([{ name: 'Prof. A. Nair', email: 'private@example.test' }]),
        teamMembers: 'Ravi Kumar (CS)',
      },
    });
    expect(screen.getByText('Guide:')).toBeInTheDocument();
    expect(screen.getByText('Prof. A. Nair')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Team Project: Ravi Kumar/ })).toBeInTheDocument();
  });

  it('shows names from structured supervisor details, never the serialized JSON', () => {
    const stored = JSON.stringify([{ userId: 'private-id', name: 'Dr. K. Venkataraman', email: 'private@example.test' }]);
    card({ postType: 'thesis', details: { supervisor: stored } });
    expect(screen.getByText('Dr. K. Venkataraman')).toBeInTheDocument();
    expect(screen.queryByText(stored)).toBeNull();
  });

  it('opens co-author entries and links platform people to their profile', () => {
    const stored = JSON.stringify([
      { userId: 'private-id', name: 'Rohan Sharma', username: 'rohan.s', email: 'private@example.test' },
      { name: 'Meera Iyer', organisation: 'IISc', email: 'meera@example.test' },
    ]);
    card({ postType: 'research_paper', details: { coauthors: stored } });
    fireEvent.click(screen.getByRole('button', { name: /Co-authors: Rohan Sharma, Meera Iyer/ }));
    const list = screen.getByRole('dialog', { name: 'Co-authors' });
    expect(within(list).getByText('Meera Iyer')).toBeInTheDocument();
    expect(within(list).queryByRole('link', { name: 'Meera Iyer' })).toBeNull();
    fireEvent.click(within(list).getByRole('button', { name: 'View profile of Rohan Sharma' }));
    const profile = screen.getByRole('dialog', { name: 'Co-author profile' });
    expect(within(profile).getByRole('link', { name: 'Rohan Sharma' })).toHaveAttribute('href', '/profile/rohan.s');
    expect(within(profile).queryByText(/private@example\.test|private-id/)).toBeNull();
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
  it('carries the five prototype tabs on a project post, defaulting to Public Reviews with its observation input', () => {
    card({ postType: 'ug_stem_project' });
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
    expect(screen.getByRole('textbox', { name: 'Peer review' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send review' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Team update' })).toBeNull();
  });

  it('switches the panel below on click and keeps what each panel was given', async () => {
    addComment.mockResolvedValue(saved('Crisp RF budget for the array.'));
    // The author: Team Live Chat is open to them.
    card({ postType: 'ug_stem_project', mine: true });
    const type = 'Crisp RF budget for the array.';

    fireEvent.click(screen.getByRole('tab', { name: /Team Live Chat/ }));
    expect(screen.getByRole('tab', { name: /Team Live Chat/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /Public Reviews/ })).toHaveAttribute('aria-selected', 'false');
    expect(screen.queryByRole('textbox', { name: 'Peer review' })).toBeNull();
    fireEvent.change(screen.getByRole('textbox', { name: 'Team update' }), {
      target: { value: 'Motor drivers arrived.' },
    });

    // Back to Public Reviews: the chat kept its text, the input is back.
    fireEvent.click(screen.getByRole('tab', { name: /Public Reviews/ }));
    expect(screen.queryByRole('textbox', { name: 'Team update' })).toBeNull();
    fireEvent.change(screen.getByRole('textbox', { name: 'Peer review' }), {
      target: { value: type },
    });

    fireEvent.click(screen.getByRole('tab', { name: /Team Live Chat/ }));
    expect(screen.getByRole('textbox', { name: 'Team update' })).toHaveValue('Motor drivers arrived.');
    fireEvent.click(screen.getByRole('tab', { name: /Public Reviews/ }));
    expect(screen.getByRole('textbox', { name: 'Peer review' })).toHaveValue(type);

    // An observation is sent from the one input and listed above it.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Send review' }));
    });
    expect(addComment).toHaveBeenCalledWith('p1', 'Crisp RF budget for the array.');
    const sent = await screen.findByText('Crisp RF budget for the array.');
    expect(sent.closest('li')).toHaveTextContent('You:');
    expect(screen.getByRole('textbox', { name: 'Peer review' })).toHaveValue('');
  });

  it('keeps a review out of the list, and the text in the box, when it could not be saved', async () => {
    addComment.mockReset();
    addComment.mockRejectedValue(new Error('Session expired'));
    card({});
    fireEvent.change(screen.getByRole('textbox', { name: 'Peer review' }), {
      target: { value: 'Will not save' },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Send review' }));
    });

    expect(await screen.findByRole('alert')).toHaveTextContent('Your review was not posted');
    expect(screen.queryByText('Will not save', { selector: 'li *, li' })).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Peer review' })).toHaveValue('Will not save');
  });

  it('raises the card comment count when a review is saved', async () => {
    addComment.mockReset();
    addComment.mockResolvedValue(saved('Counted'));
    card({});
    expect(screen.queryByText('1 review')).toBeNull();

    fireEvent.change(screen.getByRole('textbox', { name: 'Peer review' }), { target: { value: 'Counted' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Send review' }));
    });

    expect(await screen.findByText('1 review')).toBeInTheDocument();
  });

  it('reads the saved comments only when asked, so a feed makes no extra requests', async () => {
    fetchComments.mockReset();
    fetchComments.mockResolvedValue([saved('Great work', false, 'Rohan Sharma')]);
    card({ stats: { likes: 0, comments: 1, reshares: 0, liked: false, reshared: false } });
    expect(fetchComments).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Show 1 review' }));
    await waitFor(() => expect(fetchComments).toHaveBeenCalledWith('p1'));
    const line = await screen.findByText('Great work');
    expect(line.closest('li')).toHaveTextContent('Rohan Sharma:');
    expect(screen.queryByRole('button', { name: 'Show 1 review' })).toBeNull();
  });

  it('reads in place: the card is not one big link, and only the title links to the post page', () => {
    card({ postType: 'ug_stem_project', mine: true });
    const title = screen.getByRole('link', { name: 'AgriTech Sprint' });
    expect(title).toHaveAttribute('href', '/post/p1');
    // No full-card overlay: the title link no longer stretches over the whole card.
    expect(title.className).not.toMatch(/after:absolute|after:inset-0/);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('offers no link out to the full discussion, in either comment state', () => {
    // The "Open the full discussion" / "See all N reviews" jump link was
    // removed together with the post popup: comments are read in the card or
    // on the post's own page, never through an extra option here. Guards the
    // link against coming back with a merge.
    const stats = (comments: number) => ({ likes: 0, comments, reshares: 0, liked: false, reshared: false });
    card({ postType: 'ug_stem_project', stats: stats(0) });
    card({ postType: 'ug_stem_project', stats: stats(3) });
    expect(screen.queryByText(/full discussion/i)).toBeNull();
    expect(screen.queryByRole('link', { name: /See all \d+ reviews?/ })).toBeNull();
  });

  describe('Read more', () => {
    beforeEach(() => fetchPostDetail.mockReset());

    it('shows no Read more for a short text', () => {
      card({ excerpt: 'A 24-hour build sprint.' });
      expect(screen.queryByRole('button', { name: 'Read more' })).toBeNull();
    });

    it('loads the full text of a cut post and opens it in the feed, then folds it again', async () => {
      const cut = `${'Soil sensors across forty farms. '.repeat(8).slice(0, 279)}…`;
      fetchPostDetail.mockResolvedValue({
        status: 'ready',
        post: { ...base, body: 'Soil sensors across forty farms.\n\nThe full write-up, every paragraph.' },
      });
      card({ excerpt: cut });

      const more = screen.getByRole('button', { name: 'Read more' });
      expect(more).toHaveAttribute('aria-expanded', 'false');
      await act(async () => {
        fireEvent.click(more);
      });

      expect(fetchPostDetail).toHaveBeenCalledWith('p1');
      expect(screen.getByText(/The full write-up, every paragraph\./)).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).toBeNull();
      const less = screen.getByRole('button', { name: 'Show less' });
      expect(less).toHaveAttribute('aria-expanded', 'true');

      fireEvent.click(less);
      expect(screen.queryByText(/The full write-up/)).toBeNull();
      // Opening again uses the text already loaded.
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Read more' }));
      });
      expect(fetchPostDetail).toHaveBeenCalledTimes(1);
    });

    it('says so, and stays folded, when the full text cannot be loaded', async () => {
      fetchPostDetail.mockResolvedValue({ status: 'error', message: 'down' });
      card({ excerpt: `${'x'.repeat(280)}…` });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Read more' }));
      });
      expect(screen.getByRole('alert')).toHaveTextContent('The full text could not be loaded.');
      expect(screen.getByRole('button', { name: 'Read more' })).toHaveAttribute('aria-expanded', 'false');
    });
  });

  it('locks Team Live Chat for anyone outside the team', () => {
    card({ postType: 'ug_stem_project', mine: false, details: { teamMembers: 'Rohan Sharma (Mechatronics)' } });
    fireEvent.click(screen.getByRole('tab', { name: /Team Live Chat/ }));
    expect(screen.getByText('Team Live Chat is private')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Team update' })).toBeNull();
  });

  it('opens Team Live Chat to a tagged team member', () => {
    render(
      <PostCard
        post={{ ...base, postType: 'ug_stem_project', mine: false, details: { teamMembers: 'Rohan Sharma (Mechatronics), Vikram Malhotra' } }}
        viewerName="vikram malhotra"
      />,
    );
    fireEvent.click(screen.getByRole('tab', { name: /Team Live Chat/ }));
    expect(screen.queryByText('Team Live Chat is private')).toBeNull();
    fireEvent.change(screen.getByRole('textbox', { name: 'Team update' }), { target: { value: 'PCB v2 ordered.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send team update' }));
    expect(screen.getByText('PCB v2 ordered.')).toBeInTheDocument();
  });

  it('shows the hub links in Code & Document Hub only, and locks them on a patented post', () => {
    const hub = {
      githubRepoUrl: 'https://github.com/example/soil',
      googleDriveUrl: 'https://drive.google.com/drive/folders/abc',
      registerLink: 'https://hack.example/register',
    };
    const open = card({ postType: 'ug_stem_project', details: hub });
    expect(screen.queryByRole('link', { name: /GitHub Repo/ })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /Code & Document Hub/ }));
    const panel = screen.getByRole('tabpanel');
    expect(within(panel).getByRole('link', { name: /GitHub Repo/ })).toHaveAttribute('href', 'https://github.com/example/soil');
    expect(within(panel).getByRole('link', { name: /Google Drive/ })).toBeInTheDocument();
    // The card's own CTA link is not repeated here.
    expect(within(panel).queryByRole('link', { name: /Register/ })).toBeNull();
    open.unmount();

    // Patented and not the author's: the padlock, no links.
    card({ postType: 'ug_stem_project', mine: false, details: { ...hub, ipProtection: 'PATENTED', accessPolicy: 'NDA_REQUIRED' } });
    fireEvent.click(screen.getByRole('tab', { name: /Code & Document Hub/ }));
    expect(screen.getByText('Code & Document Hub is Protected')).toBeInTheDocument();
    expect(within(screen.getByRole('tabpanel')).queryAllByRole('link')).toHaveLength(0);
  });

  it('says so when a post has nothing for the blogs and hub panels', () => {
    card({ postType: 'ug_stem_project', details: {} });
    fireEvent.click(screen.getByRole('tab', { name: /Research Blogs/ }));
    expect(screen.getByText(/No research blogs or notes/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /Code & Document Hub/ }));
    expect(screen.getByText(/No research document, repositories or demo video/)).toBeInTheDocument();
  });

  it('offers a post draft and share links in Share & Promote', () => {
    card({});
    fireEvent.click(screen.getByRole('tab', { name: /Share & Promote/ }));
    expect((screen.getByRole('textbox', { name: 'Post draft to share' }) as HTMLTextAreaElement).value).toContain(
      '"AgriTech Sprint"',
    );
    expect(screen.getByRole('link', { name: /LinkedIn/ }).getAttribute('href')).toMatch(/^https:\/\/www\.linkedin\.com\//);
    expect(screen.getByRole('link', { name: /WhatsApp/ }).getAttribute('href')).toMatch(/^https:\/\/wa\.me\//);
  });

  it('uses the external apply link instead of the Apply tab when the author supplied one', () => {
    for (const postType of ['job_opening', 'internship_opening']) {
      const view = card({ postType, details: { company: 'Acme', applyLink: 'https://acme.example/apply' } });
      const tabs = within(screen.getByRole('tablist', { name: 'Project workspace' })).getAllByRole('tab');
      expect(tabs.map((tab) => tab.textContent?.replace(/\s+/g, ' ').trim())).toEqual(['💬 Public Reviews', '📣 Share & Promote']);
      // The external apply action and the review box stay; the in-card Apply
      // tab is hidden so only one apply path is offered.
      expect(screen.getByRole('link', { name: /^Apply now/ })).toBeInTheDocument();
      expect(screen.getByRole('textbox', { name: 'Peer review' })).toBeInTheDocument();
      view.unmount();
    }
    applyWithDetails.mockClear();
  });

  it('sends everything typed in the Apply tab to the post author', async () => {
    applyWithDetails.mockClear();
    card({ postType: 'job_opening', details: { company: 'Acme' } });
    fireEvent.click(screen.getByRole('tab', { name: /Apply/ }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: 'Asha Rao' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Qualification' }), { target: { value: 'B.Tech' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Experience' }), { target: { value: '2 years' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), { target: { value: 'I built similar systems.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(applyWithDetails).toHaveBeenCalledWith('p1', {
      name: 'Asha Rao',
      qualification: 'B.Tech',
      experience: '2 years',
      message: 'I built similar systems.',
    }));
    expect(screen.getByText(/Application sent/)).toBeInTheDocument();
  });

  it('calls a research paper’s co-authors by name instead of a project team', () => {
    card({ postType: 'research_paper', details: { venue: 'Nature', publication: 'Published', coauthors: 'Asha Rao, Rohan Sharma' } });
    expect(screen.getByRole('button', { name: /Co-authors: Asha Rao/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Team Project/ })).toBeNull();
  });

  it('keeps the workspace off other non-project types too (a hackathon)', () => {
    card({});
    expect(screen.queryByRole('tab', { name: /Team Live Chat/ })).toBeNull();
    expect(screen.queryByRole('tab', { name: /Research Blogs/ })).toBeNull();
    expect(screen.queryByRole('tab', { name: /Code & Document Hub/ })).toBeNull();
  });

  it('moves between tabs with the arrow keys', () => {
    card({});
    const first = screen.getByRole('tab', { name: /Public Reviews/ });
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowLeft' });
    const last = screen.getByRole('tab', { name: /Share & Promote/ });
    expect(last).toHaveAttribute('aria-selected', 'true');
    expect(last).toHaveFocus();
  });
});

describe('PostCard: no legacy action buttons', () => {
  it('has no Endorse, Discuss, Reshare or Share button, only the counts', () => {
    card({ stats: { likes: 3, comments: 2, reshares: 1, liked: false, reshared: false } });
    for (const name of [/^Endorse/i, /^Discuss/i, /^Reshare/i, /^Share$/i]) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
    expect(screen.getByText('3 likes · 2 reviews · 1 reshare')).toBeInTheDocument();
  });
});

describe('PostCard: the Like button', () => {
  const stats = (likes: number, liked: boolean) => ({ likes, comments: 0, reshares: 0, liked, reshared: false });

  it('likes with one click: optimistic first, then the server’s fresh counts win', async () => {
    setLike.mockReset();
    setLike.mockResolvedValue({ likes: 6, comments: 2, reshares: 1, liked: true, reshared: false });
    card({ stats: { likes: 4, comments: 2, reshares: 1, liked: false, reshared: false } });
    const button = screen.getByRole('button', { name: 'Like, 4' });
    expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('4 likes · 2 reviews · 1 reshare')).toBeInTheDocument();

    fireEvent.click(button);
    // Optimistic: it flips and the count moves before the answer lands.
    expect(screen.getByRole('button', { name: 'Liked, 5' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('5 likes · 2 reviews · 1 reshare')).toBeInTheDocument();
    expect(setLike).toHaveBeenCalledWith('p1', true);

    // The server's own answer corrects the count (someone else liked too).
    await waitFor(() => expect(screen.getByRole('button', { name: 'Liked, 6' })).toBeInTheDocument());
    expect(screen.getByText('6 likes · 2 reviews · 1 reshare')).toBeInTheDocument();
  });

  it('unlikes back down through the same endpoint', async () => {
    setLike.mockReset();
    setLike.mockResolvedValue(stats(0, false));
    card({ stats: stats(1, true) });
    const button = screen.getByRole('button', { name: 'Liked, 1' });
    expect(button).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(button);
    expect(setLike).toHaveBeenCalledWith('p1', false);
    expect(screen.getByRole('button', { name: 'Like, 0' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByText('1 like')).toBeNull();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Like, 0' })).toBeInTheDocument());
  });

  it('puts the old state back and says so when the call fails', async () => {
    setLike.mockReset();
    setLike.mockRejectedValue(new Error('offline'));
    card({ stats: stats(2, false) });

    fireEvent.click(screen.getByRole('button', { name: 'Like, 2' }));
    const note = await screen.findByRole('status');
    expect(note).toHaveTextContent('That did not go through. Try again.');
    expect(screen.getByRole('button', { name: 'Like, 2' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('2 likes')).toBeInTheDocument();
  });

  it('likes in place: clicking Like opens nothing', async () => {
    setLike.mockReset();
    setLike.mockResolvedValue(stats(1, true));
    render(<PostCard post={{ ...base }} />);

    fireEvent.click(screen.getByRole('button', { name: 'Like, 0' }));
    await waitFor(() => expect(setLike).toHaveBeenCalledWith('p1', true));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe("PostCard: the verified tick and the logo are the server's facts", () => {
  const orgPost = (author: Partial<FeedPost['author']>): Partial<FeedPost> => ({
    accountType: 'organization',
    author: { displayName: 'Acme Labs', avatarUrl: null, username: null, logoUrl: null, verified: false, ...author },
  });

  it('draws the tick and "Domain verified" only when the body is verified', () => {
    card(orgPost({ verified: true }));
    expect(screen.getByTitle('Verified organisation')).toBeInTheDocument();
    expect(screen.getByText('Domain verified')).toBeInTheDocument();
  });

  it('never draws them for an unverified organisation — account type alone proves nothing', () => {
    card(orgPost({ verified: false }));
    expect(screen.queryByLabelText('Verified')).toBeNull();
    expect(screen.queryByText('Domain verified')).toBeNull();
  });

  it('never draws them for a person without a verified work email', () => {
    card({ accountType: 'individual', author: { displayName: 'Asha Rao', avatarUrl: null, username: null, logoUrl: null, verified: false } });
    expect(screen.queryByLabelText('Verified')).toBeNull();
    expect(screen.queryByText('Domain verified')).toBeNull();
    expect(screen.queryByText('Connect')).toBeNull();
  });

  it('a person with a verified work email gets the small tick, never the organisation badge', () => {
    card({ accountType: 'individual', author: { displayName: 'Asha Rao', avatarUrl: null, username: null, logoUrl: null, verified: true } });
    expect(screen.getByLabelText('Verified')).toHaveAttribute('title', 'Verified work email');
    expect(screen.queryByText('Domain verified')).toBeNull();
  });

  it("shows the body logo when it has one, instead of a person's avatar slot", () => {
    const { container } = card(orgPost({ logoUrl: 'https://cdn.test/acme.png' }));
    expect(container.querySelector('img')).toHaveAttribute('src', 'https://cdn.test/acme.png');
  });

  it("falls back to the avatar when there is no logo (a person's picture)", () => {
    const { container } = card({
      accountType: 'individual',
      author: { displayName: 'Asha Rao', avatarUrl: 'https://cdn.test/asha.png', username: null, logoUrl: null, verified: false },
    });
    expect(container.querySelector('img')).toHaveAttribute('src', 'https://cdn.test/asha.png');
  });
});

describe('PostCard: the patent record is public, short and hidden until asked', () => {
  const patented: Partial<FeedPost> = {
    postType: 'ug_stem_project',
    title: 'Epidermal Desensitization Method',
    details: {
      ipProtection: 'PATENTED',
      patentApplicationNumber: '1432/MUMNP/2010',
      patentGrantDate: '2016-04-01',
      patentTitle: 'A method of adapting the procedure for epidermal desensitization',
      patentNumber: '272455',
      patentApplicationStatus: 'Granted',
    },
  };

  it('keeps the record collapsed to one short line until asked', () => {
    card(patented);
    const record = screen.getByRole('region', { name: 'Patent record' });
    const toggle = within(record).getByRole('button', { name: /Patent record/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    // The short line says which patent it is; the five details stay folded.
    expect(within(record).getByText('272455 · Granted')).toBeInTheDocument();
    expect(within(record).queryByText('1432/MUMNP/2010')).toBeNull();
  });

  it('opens all five register details on request, and folds them away again', () => {
    card(patented);
    const record = screen.getByRole('region', { name: 'Patent record' });
    const toggle = within(record).getByRole('button', { name: /Patent record/ });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    for (const value of [
      '1432/MUMNP/2010',
      '2016-04-01',
      'A method of adapting the procedure for epidermal desensitization',
      '272455',
      'Granted',
    ]) {
      expect(within(record).getByText(value)).toBeInTheDocument();
    }
    // The register details come from the owner, not from the patent office.
    expect(record).toHaveTextContent(/not affiliated with, endorsed by, or operated by the Intellectual Property Office of India/);
    fireEvent.click(toggle);
    expect(within(record).queryByText('1432/MUMNP/2010')).toBeNull();
  });

  it('shows no patent record for a post that is not patented', () => {
    card({ postType: 'ug_stem_project', details: { ipProtection: 'COPYRIGHT', patentNumber: '272455' } });
    expect(screen.queryByRole('region', { name: 'Patent record' })).toBeNull();
  });
});

describe('PostCard: an institution announcement', () => {
  it('carries the Announcement strip and the institution as author', () => {
    card({
      postType: 'announcement',
      accountType: 'institution',
      title: 'Semester results are out',
      author: { displayName: 'Kaveri College', avatarUrl: null, username: null, logoUrl: '/logo.png', verified: true },
    });
    const article = screen.getByTestId('feed-post');
    expect(article).toHaveAttribute('data-announcement', 'true');
    expect(within(article).getAllByText('Announcement').length).toBeGreaterThan(0);
    expect(article.querySelector('.lucide-megaphone')).not.toBeNull();
    expect(within(article).getByText('Kaveri College')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Semester results are out' })).toHaveAttribute('href', '/post/p1');
  });

  it('leaves every other type without it', () => {
    card({});
    const article = screen.getByTestId('feed-post');
    expect(article).not.toHaveAttribute('data-announcement');
    expect(within(article).queryByText('Announcement')).toBeNull();
  });
});

describe('PostCard: an institution-only post', () => {
  it('says it is Institution-only to the people who can see it', () => {
    card({ accountType: 'institution', postType: 'ug_stem_project', audience: 'institution' });
    expect(screen.getByTestId('institution-only')).toHaveTextContent('Institution-only');
  });

  it('carries no such badge on a public post', () => {
    card({ audience: 'public' });
    expect(screen.queryByTestId('institution-only')).toBeNull();
  });
});
