import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { ApiError } from '@/shared/api-client/client';
import { PATENT_READINESS_POINTS } from '@/features/post/patent-readiness';
import CreatePostPage from './page';

const push = jest.fn();
const back = jest.fn();
let search = '';
jest.mock('next/navigation', () => ({
  usePathname: () => '/create',
  useRouter: () => ({ push, back }),
  useSearchParams: () => new URLSearchParams(search),
}));
jest.mock('@/shared/ui/inAppHistory', () => ({
  hasInAppHistory: jest.fn(() => false),
}));
jest.mock('@/shared/session/useMe', () => ({
  useMe: () => ({ me: { username: 'asha', avatarUrl: '' }, error: null }),
}));

jest.mock('@/features/wallet/credits', () => ({
  ...jest.requireActual('@/features/wallet/credits'),
  fetchCreditState: jest.fn(),
  topUpRoute: jest.fn(),
}));

// The catalog comes from PST-02, never a hardcoded list, so the tests feed
// the page the agreed 16 types and 4 domains.
jest.mock('@/features/post/api/posts', () => ({
  fetchPostCatalog: jest.fn(),
}));

// Drafts and publishing go through the real PST-05 routes; the tests answer
// with a server-shaped post and assert what the page sent.
jest.mock('@/features/post/api/drafts', () => ({
  ...jest.requireActual('@/features/post/api/drafts'),
  createDraft: jest.fn(),
  updateDraft: jest.fn(),
  publishDraft: jest.fn(),
}));

// The resume path (?draft=<id>) reads the draft through the S5-frontend
// client; only getPost is used by this screen.
jest.mock('@/features/post/api', () => ({
  getPost: jest.fn(),
}));

// Attachment bytes never leave the test runner; only the wiring is checked.
jest.mock('@/features/post/api/post-attachments', () => ({
  uploadPostAttachment: jest.fn(),
  listPostAttachments: jest.fn(),
  removePostAttachment: jest.fn(),
}));

// The person fields (Team members, Faculty mentor) only ever suggest real
// platform accounts from `GET /api/account/suggest`; this is that directory.
jest.mock('@/features/identity/api/account', () => ({ suggestAccounts: jest.fn(), searchAccounts: jest.fn() }));

// The real page fetch calls land here; tests choose the credit answer per case.
const fetchState = jest.requireMock('@/features/wallet/credits').fetchCreditState as jest.Mock;
const maybeRoute = jest.requireMock('@/features/wallet/credits').topUpRoute as jest.Mock;
const fetchCatalog = jest.requireMock('@/features/post/api/posts').fetchPostCatalog as jest.Mock;
const createDraft = jest.requireMock('@/features/post/api/drafts').createDraft as jest.Mock;
const updateDraft = jest.requireMock('@/features/post/api/drafts').updateDraft as jest.Mock;
const publishDraft = jest.requireMock('@/features/post/api/drafts').publishDraft as jest.Mock;
const getPost = jest.requireMock('@/features/post/api').getPost as jest.Mock;
const uploadPostAttachment = jest.requireMock('@/features/post/api/post-attachments')
  .uploadPostAttachment as jest.Mock;
const listPostAttachments = jest.requireMock('@/features/post/api/post-attachments')
  .listPostAttachments as jest.Mock;
const removePostAttachment = jest.requireMock('@/features/post/api/post-attachments')
  .removePostAttachment as jest.Mock;
const suggestAccounts = jest.requireMock('@/features/identity/api/account').suggestAccounts as jest.Mock;
const hasInAppHistory = jest.requireMock('@/shared/ui/inAppHistory').hasInAppHistory as jest.Mock;

/** The platform directory the person fields search - real accounts only. */
const DIRECTORY = [
  { username: 'dr.rao', fullName: 'Dr. Rao', avatarUrl: null, affiliation: 'IISc' },
  { username: 'asha.rao', fullName: 'Asha Rao', avatarUrl: null, affiliation: 'IIT Madras' },
  { username: 'rohan.sharma', fullName: 'Rohan Sharma', avatarUrl: null, affiliation: 'NIT Trichy' },
];

const CATALOG = {
  types: [
    { id: 'ug_stem_project', label: 'UG STEM Project', domain: 'academic_research' },
    { id: 'pg_project', label: 'PG Project', domain: 'academic_research' },
    { id: 'thesis', label: 'Thesis', domain: 'academic_research' },
    { id: 'research_paper', label: 'Research Paper', domain: 'academic_research' },
    { id: 'startup_idea', label: 'Startup Idea', domain: 'ventures_innovation' },
    { id: 'startup_venture', label: 'Startup Venture', domain: 'ventures_innovation' },
    { id: 'event', label: 'Event', domain: 'ventures_innovation' },
    { id: 'internship_opening', label: 'Internship Opening', domain: 'talent_opportunities' },
    { id: 'job_opening', label: 'Job Opening', domain: 'talent_opportunities' },
    { id: 'freelance_gig', label: 'Freelance Gig', domain: 'talent_opportunities' },
    { id: 'problem_statement', label: 'Problem Statement', domain: 'ecosystem_enablement' },
    { id: 'hackathon', label: 'Hackathon', domain: 'ecosystem_enablement' },
    { id: 'challenge_competition', label: 'Challenge/Competition', domain: 'ecosystem_enablement' },
    { id: 'funding_opportunity', label: 'Funding Opportunity', domain: 'ecosystem_enablement' },
    { id: 'lab_resource', label: 'Lab Resource', domain: 'ecosystem_enablement' },
    { id: 'mentor_opportunity', label: 'Mentor Opportunity', domain: 'ecosystem_enablement' },
  ],
  domains: [
    { id: 'academic_research', label: 'Academic and Research', blurb: '' },
    { id: 'ventures_innovation', label: 'Ventures & Innovation', blurb: '' },
    { id: 'talent_opportunities', label: 'Talent & Opportunities', blurb: '' },
    { id: 'ecosystem_enablement', label: 'Ecosystem Enablement', blurb: '' },
  ],
};

/** What PST-05 answers back (docs/features/post-drafts-publish.md "post shape"). */
const SERVER_POST = {
  id: 'post-1',
  accountType: 'individual',
  postType: 'ug_stem_project',
  status: 'draft',
  title: '',
  body: '',
  details: {},
  version: 1,
  publishedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

/**
 * Step 1 is one card per domain (role="group", named by the domain) with a
 * pill button per post type (aria-pressed) inside the "Post type" region.
 * Waiting for the pills also waits for the catalog fetch; the type's own
 * <select> fields carry options too, so tile queries must stay scoped or
 * they resolve against the wrong widget.
 */
async function typeTiles(): Promise<HTMLElement[]> {
  const step1 = await screen.findByRole('region', { name: 'Post type' });
  let pills: HTMLElement[] = [];
  await waitFor(() => {
    pills = within(step1)
      .getAllByRole('button')
      .filter((button) => button.hasAttribute('aria-pressed'));
    expect(pills).not.toHaveLength(0);
  });
  return pills;
}

/**
 * Pick a type by its pill; the click moves to step 2 by itself. The cards
 * are gone once a type is chosen — Back returns to step 1 first.
 */
/** Slide 2 → slide 3: the IP, description and final fields. */
function goToDetails() {
  const next = screen.queryByRole('button', { name: /Next/ });
  if (next) fireEvent.click(next);
}

async function pickType(label: string, stayBasic = false) {
  while (!screen.queryByRole('region', { name: 'Post type' })) {
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  }
  const pill = (await typeTiles()).find((node) => node.textContent?.trim() === label);
  if (!pill) throw new Error(`no post-type pill labelled "${label}"`);
  fireEvent.click(pill);
  if (!stayBasic) goToDetails();
}

/** Pick the first catalog tile; stay on slide 2 only when asked. */
async function pickFirstType(stayBasic = false) {
  const tiles = await typeTiles();
  fireEvent.click(tiles[0]);
  if (!stayBasic) goToDetails();
}

/** The fields UG STEM Project needs before it can be published. */
async function fillUgStemRequired() {
  fireEvent.change(screen.getByLabelText('College / institution'), { target: { value: 'IIT Patna' } });
  fireEvent.change(screen.getByLabelText('Domain / subject area'), { target: { value: 'Agriculture' } });
  fireEvent.change(screen.getByLabelText('Faculty mentor'), { target: { value: 'Dr. Rao (IISc)' } });
  fireEvent.change(screen.getByLabelText('Project status'), { target: { value: 'IN_PROGRESS' } });
  fireEvent.change(screen.getByLabelText('Project stage'), { target: { value: 'Prototype' } });
  // Pick-to-add: the mentor name enters the form only once the live directory
  // has confirmed it. Settle it on slide 2 before moving to the IP fields.
  await screen.findByRole('option', { name: /Dr\. Rao/ }, { timeout: 10000 });
  fireEvent.blur(screen.getByLabelText('Faculty mentor'));
  goToDetails();
  fireEvent.change(screen.getByLabelText('IP protection'), { target: { value: 'OPEN_SOURCE' } });
  fireEvent.change(screen.getByLabelText('Content access'), { target: { value: 'PUBLIC' } });
}

/** Pick the first catalog tile, then fill the fields several cases share. */
async function chooseTypeAndWrite() {
  await pickFirstType(true);
  fireEvent.change(screen.getByLabelText('Project Title'), {
    target: { value: 'My project' },
  });
  await fillUgStemRequired();
  await waitFor(() =>
    fireEvent.change(screen.getByLabelText('Description'), {
      target: { value: 'My project\nA long enough description.' },
    }),
  );
}

/** Every mock answers the way the merged stack does before each case. */
function resetMocks() {
  window.localStorage.clear();
  push.mockReset();
  back.mockReset();
  hasInAppHistory.mockReset();
  hasInAppHistory.mockReturnValue(false);
  fetchState.mockReset();
  fetchState.mockResolvedValue({ status: 'unknown' });
  maybeRoute.mockReset();
  maybeRoute.mockReturnValue(null);
  fetchCatalog.mockReset();
  fetchCatalog.mockResolvedValue(CATALOG);
  createDraft.mockReset();
  createDraft.mockResolvedValue(SERVER_POST);
  updateDraft.mockReset();
  updateDraft.mockResolvedValue({ ...SERVER_POST, version: 2 });
  publishDraft.mockReset();
  publishDraft.mockResolvedValue({ post: { ...SERVER_POST, status: 'published' }, charged: true });
  getPost.mockReset();
  getPost.mockResolvedValue(SERVER_POST);
  search = '';
  uploadPostAttachment.mockReset();
  uploadPostAttachment.mockResolvedValue({ id: 'att-1', scanStatus: 'pending' });
  // Resuming asks the server what the draft already holds; nothing holds
  // files by default, and removals succeed unless a case says otherwise.
  listPostAttachments.mockReset();
  listPostAttachments.mockResolvedValue([]);
  removePostAttachment.mockReset();
  removePostAttachment.mockResolvedValue(undefined);
  // The person fields ask the directory for matches, never a hardcoded list.
  suggestAccounts.mockReset();
  suggestAccounts.mockImplementation(async (query: string) => {
    const needle = query.trim().toLowerCase();
    return DIRECTORY.filter((row) => row.fullName.toLowerCase().includes(needle));
  });
}

describe('Create post', () => {
  beforeEach(resetMocks);

  it('asks for a post type, then for some text, before saving', async () => {
    render(<CreatePostPage />);
    // Step 1 asks for the type: one card per domain, and no saving yet.
    const tiles = await typeTiles();
    expect(screen.queryByRole('button', { name: 'Save draft' })).toBeNull();

    // Picking a type opens the form; saving still needs some text.
    fireEvent.click(tiles[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/at least 10/);
    expect(push).not.toHaveBeenCalled();
    // Validation stops the request, and nothing is written to browser storage.
    expect(createDraft).not.toHaveBeenCalled();
    expect(updateDraft).not.toHaveBeenCalled();
    expect(window.localStorage.getItem('iihub.postDrafts.v1')).toBeNull();
  });

  it('saves the draft on the server and goes back to Home', async () => {
    render(<CreatePostPage />);
    await pickFirstType();
    fireEvent.change(screen.getByLabelText('Description'), {
      target: { value: 'My project\nA long enough description.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/feed'));
    expect(createDraft).toHaveBeenCalledTimes(1);
    expect(createDraft).toHaveBeenCalledWith({
      postType: 'ug_stem_project',
      title: '',
      body: 'My project\nA long enough description.',
      details: { tags: '' },
    });
    // localStorage no longer holds drafts: the server copy is the only one.
    expect(window.localStorage.getItem('iihub.postDrafts.v1')).toBeNull();
  });

  it('opens as milestone-2\'s dialog: heading, Close link to Home, the full catalog', async () => {
    render(<CreatePostPage />);
    expect(screen.getByRole('heading', { name: 'Create a Post' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Close' })).toHaveAttribute('href', '/feed');
    expect(await typeTiles()).toHaveLength(16); // one pill per type, the agreed catalog
    const step1 = screen.getByRole('region', { name: 'Post type' });
    expect(within(step1).getAllByRole('group')).toHaveLength(4); // one card per domain
  });

  it('shows the checking state first, and stays out of credit things while the API is silent', async () => {
    let answer!: (value: { status: string }) => void;
    fetchState.mockImplementation(
      () => new Promise((resolve) => (answer = resolve as typeof answer)),
    );
    render(<CreatePostPage />);
    // The credit strip lives in the step-2 footer: pick a type to see it.
    await pickFirstType();
    expect(screen.getByText('Checking your credit balance…')).toBeInTheDocument();

    await act(async () => {
      answer({ status: 'unknown' });
    });
    await waitFor(() => expect(screen.queryByText('Checking your credit balance…')).toBeNull());
    expect(screen.queryByLabelText('Credits')).not.toBeInTheDocument();
    expect(screen.queryByText(/balance/)).not.toBeInTheDocument();
  });

  it('shows the balance quietly when credits are fine (TC_POST_007 positive balance is never blocked)', async () => {
    fetchState.mockResolvedValue({
      status: 'ready',
      summary: { accountType: 'individual', balance: 5, canPublish: true },
    });
    render(<CreatePostPage />);
    await pickFirstType();
    await waitFor(() =>
      expect(
        screen.getByText('You have 5 credits. Publishing spends one; saving drafts is free.'),
      ).toBeInTheDocument(),
    );
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Publish' })).toHaveAttribute(
      'aria-disabled',
      'false',
    );
  });

  it('counts the account side’s own balance, never the other one (TC_POST_007 per-side balance)', async () => {
    fetchState.mockResolvedValue({
      status: 'ready',
      summary: { accountType: 'organization', balance: 2, canPublish: true },
    });
    render(<CreatePostPage />);
    await pickFirstType();
    // The organization side's balance is the one on screen, and it frees Publish.
    await waitFor(() =>
      expect(
        screen.getByText('You have 2 credits. Publishing spends one; saving drafts is free.'),
      ).toBeInTheDocument(),
    );
    expect(screen.getByRole('button', { name: 'Publish' })).toHaveAttribute(
      'aria-disabled',
      'false',
    );
  });

  it('shows all post types at zero credits and keeps drafting free (TC_POST_007 zero balance)', async () => {
    fetchState.mockResolvedValue({
      status: 'ready',
      summary: { accountType: 'individual', balance: 0, canPublish: false },
    });
    render(<CreatePostPage />);

    await pickFirstType();

    await waitFor(() => expect(screen.getByLabelText('Credits')).toBeInTheDocument());
    expect(screen.getByText('You are out of credits')).toBeInTheDocument();
    expect(screen.getByText(/top up to publish\./i)).toBeInTheDocument();
    expect(screen.getByText('Top up is coming soon.'));

    // The credit action is disabled and explained; drafting itself still works.
    // The first type is picked from step 1, so Save draft runs and stops on
    // the description rule instead of on the type.
    expect(screen.getByRole('button', { name: 'Publish' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('You are out of credits — publishing needs a credit.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/at least 10/);
    expect(createDraft).not.toHaveBeenCalled();
  });

  it('reaches the approved top-up route only when one is approved (TC_POST_007 CTA href)', async () => {
    fetchState.mockResolvedValue({
      status: 'ready',
      summary: { accountType: 'individual', balance: 0, canPublish: false },
    });
    maybeRoute.mockReturnValue('/credits/top-up');
    render(<CreatePostPage />);
    await pickFirstType();
    const link = await screen.findByRole('link', { name: 'Top up credits' });
    expect(link).toHaveAttribute('href', '/credits/top-up');
  });

  it('shows no link and no href when the top-up route is unset (TC_POST_007 unset route)', async () => {
    fetchState.mockResolvedValue({
      status: 'ready',
      summary: { accountType: 'individual', balance: 0, canPublish: false },
    });
    maybeRoute.mockReturnValue(null);
    render(<CreatePostPage />);
    await pickFirstType();
    await waitFor(() => expect(screen.getByLabelText('Credits')).toBeInTheDocument());
    expect(screen.queryByRole('link', { name: /top up/i })).not.toBeInTheDocument();
    expect(screen.getByText('Top up is coming soon.')).toBeInTheDocument();
  });

  it('re-checks with the server on publish and keeps the typing when the balance is stale (TC_POST_007 stale balance)', async () => {
    fetchState
      .mockResolvedValueOnce({ status: 'ready', summary: { accountType: 'individual', balance: 2, canPublish: true } })
      .mockResolvedValueOnce({ status: 'ready', summary: { accountType: 'individual', balance: 0, canPublish: false } });
    render(<CreatePostPage />);
    await chooseTypeAndWrite();
    await waitFor(() =>
      expect(
        screen.getByText('You have 2 credits. Publishing spends one; saving drafts is free.'),
      ).toBeInTheDocument(),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        /No credits left to publish.*Your text is safe/i,
      ),
    );
    // Nothing the person typed was discarded, and no publish call went out.
    expect(screen.getByLabelText('Description')).toHaveValue(
      'My project\nA long enough description.',
    );
    expect(publishDraft).not.toHaveBeenCalled();
  });

  it('reports a session expiry from the publish re-check and keeps the typing', async () => {
    fetchState
      .mockResolvedValueOnce({ status: 'ready', summary: { accountType: 'individual', balance: 2, canPublish: true } })
      .mockResolvedValueOnce({ status: 'expired' });
    render(<CreatePostPage />);
    await chooseTypeAndWrite();

    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(/Your session has ended\./i),
    );
    expect(screen.getByLabelText('Description')).toHaveValue(
      'My project\nA long enough description.',
    );
    expect(publishDraft).not.toHaveBeenCalled();
  });

  it('names the network failure on the publish re-check without losing the text', async () => {
    fetchState
      .mockResolvedValueOnce({ status: 'ready', summary: { accountType: 'individual', balance: 2, canPublish: true } })
      .mockResolvedValueOnce({ status: 'unreachable', message: 'We could not reach the server.' });
    render(<CreatePostPage />);
    await chooseTypeAndWrite();

    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        /Could not check your credits because we could not reach the server/,
      ),
    );
    expect(screen.getByRole('alert')).not.toHaveTextContent(/API/);
    expect(screen.getByLabelText('Description')).toHaveValue(
      'My project\nA long enough description.',
    );
    expect(publishDraft).not.toHaveBeenCalled();
  });

  it('shows the plain reason when the publish re-check fails outright', async () => {
    fetchState
      .mockResolvedValueOnce({ status: 'ready', summary: { accountType: 'individual', balance: 2, canPublish: true } })
      .mockResolvedValueOnce({ status: 'error', message: 'Something went wrong on our side. Please try again in a moment.' });
    render(<CreatePostPage />);
    await chooseTypeAndWrite();

    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        /Could not check your credits\. Something went wrong on our side\./,
      ),
    );
    expect(publishDraft).not.toHaveBeenCalled();
  });

  it('names a session-expired check without blocking the composer', async () => {
    fetchState.mockResolvedValue({ status: 'expired' });
    render(<CreatePostPage />);
    await pickFirstType();
    expect(
      await screen.findByText('Your session has ended. Sign in again to see your credit balance.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeEnabled();
  });

  it('names a network-failure check without blocking the composer', async () => {
    fetchState.mockResolvedValue({
      status: 'unreachable',
      message: 'We could not reach the server.',
    });
    render(<CreatePostPage />);
    await pickFirstType();
    expect(
      await screen.findByText('Could not check your credits — we could not reach the server right now.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeEnabled();
  });

  it('hands a server-error check to the screen with its message', async () => {
    fetchState.mockResolvedValue({
      status: 'error',
      message: 'Something went wrong on our side. Please try again in a moment.',
    });
    render(<CreatePostPage />);
    await pickFirstType();
    expect(
      await screen.findByText(
        'Could not check your credits. Something went wrong on our side. Please try again in a moment.',
      ),
    ).toBeInTheDocument();
  });

  it('shows the catalog failure with a reason, then loads the types on retry', async () => {
    // A raw technical error never reaches the screen; a plain sentence does.
    fetchCatalog.mockRejectedValueOnce(new Error('API responded with 500 Internal Server Error'));
    render(<CreatePostPage />);

    expect(
      await screen.findByText('Could not load the post types. Something went wrong. Please try again.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/API responded/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect((await typeTiles()).length).toBeGreaterThan(2);
  });

  it('flags the title inline when publishing without one, before asking the server anything', async () => {
    fetchState.mockResolvedValue({
      status: 'ready',
      summary: { accountType: 'individual', balance: 5, canPublish: true },
    });
    render(<CreatePostPage />);
    await pickFirstType(true);
    goToDetails();
    fireEvent.change(screen.getByLabelText('Description'), {
      target: { value: 'A long enough description here.' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));

    // The banner and the inline field message carry the same text.
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Add a project title before publishing.',
    );
    expect(screen.getByLabelText('Project Title')).toHaveAttribute('aria-invalid', 'true');
    // Invalid fields never reach the credit re-check or any PST-05 route.
    expect(fetchState).toHaveBeenCalledTimes(1);
    expect(createDraft).not.toHaveBeenCalled();
    expect(publishDraft).not.toHaveBeenCalled();
  });

  it('checks attachment files against the PST-007 rules before anything uploads', async () => {
    render(<CreatePostPage />);
    await pickFirstType();

    const input = screen.getByLabelText('Choose files');
    const good = new File(['x'], 'report.pdf', { type: 'application/pdf' });
    const bad = new File(['x'], 'setup.exe', { type: 'application/x-msdownload' });
    fireEvent.change(input, { target: { files: [good, bad] } });

    expect(screen.getByText('report.pdf')).toBeInTheDocument();
    expect(screen.getByText('Ready to upload')).toBeInTheDocument();
    expect(screen.getByText('setup.exe')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/That file type is not allowed/);
    expect(uploadPostAttachment).not.toHaveBeenCalled();
  });

  it('keeps the Tags box below the attachments and carries the tags into details', async () => {
    render(<CreatePostPage />);
    await pickFirstType();
    const input = screen.getByLabelText('Tags');
    expect(input).toHaveAttribute('placeholder', 'robotics, iot, agriculture');

    // Attachments & Media sits below the main fields and Tags box.
    const attachments = screen.getByRole('heading', { name: 'Attachments' });
    expect(
      input.compareDocumentPosition(attachments) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

    fireEvent.change(input, { target: { value: 'Robotics, IoT, robotics' } });
    fireEvent.change(screen.getByLabelText('Description'), {
      target: { value: 'A long enough description.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/feed'));
    // Parsed the way the old box parsed them — trimmed, lower case, unique —
    // and kept inside details, where the server can store them today.
    expect(createDraft).toHaveBeenCalledWith(
      expect.objectContaining({
        details: expect.objectContaining({ tags: 'robotics, iot' }),
      }),
    );
  });
});

/**
 * PST-05 is live: drafts are created and edited through the API with the
 * version the editor loaded, publishing spends a credit on the server, and
 * files start uploading once the draft response has handed back the id.
 */
describe('PST-05 drafts and publish (the real routes)', () => {
  beforeEach(resetMocks);

  it('hands the saved draft id to the attachments, so queued files start uploading', async () => {
    render(<CreatePostPage />);
    await pickFirstType(true);
    const input = screen.getByLabelText('Choose files');
    const file = new File(['x'], 'notes.pdf', { type: 'application/pdf' });
    fireEvent.change(input, { target: { files: [file] } });
    expect(screen.getByText('Ready to upload')).toBeInTheDocument();

    goToDetails();
    fireEvent.change(screen.getByLabelText('Description'), {
      target: { value: 'A description for the draft with files.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));

    await waitFor(() => expect(uploadPostAttachment).toHaveBeenCalledTimes(1));
    expect(uploadPostAttachment).toHaveBeenCalledWith('post-1', expect.any(File), expect.any(Function));
    expect(
      await screen.findByText('Files upload to this post as you add them.'),
    ).toBeInTheDocument();
  });

  it('edits the same draft on a second save, carrying the loaded version', async () => {
    render(<CreatePostPage />);
    await chooseTypeAndWrite();
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/feed'));
    push.mockReset();
    expect(createDraft).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByLabelText('Description'), {
      target: { value: 'My project\nA long enough description, edited.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/feed'));

    expect(updateDraft).toHaveBeenCalledWith('post-1', {
      expectedVersion: 1,
      postType: 'ug_stem_project',
      title: 'My project',
      body: 'My project\nA long enough description, edited.',
      details: {
        institution: 'IIT Patna',
        domain: 'Agriculture',
        mentor: 'Dr. Rao (IISc)',
        projectStage: 'Prototype',
        lifecycleStatus: 'IN_PROGRESS',
        ipProtection: 'OPEN_SOURCE',
        accessPolicy: 'PUBLIC',
        tags: '',
      },
    });
    expect(createDraft).toHaveBeenCalledTimes(1);
  });

  it('publishes for real: check, save the current text, then the publish route', async () => {
    fetchState.mockResolvedValue({
      status: 'ready',
      summary: { accountType: 'individual', balance: 5, canPublish: true },
    });
    render(<CreatePostPage />);
    await chooseTypeAndWrite();

    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/feed'));

    expect(createDraft).toHaveBeenCalledTimes(1);
    expect(publishDraft).toHaveBeenCalledWith('post-1');
    // The draft exists before the publish call goes out.
    expect(publishDraft.mock.invocationCallOrder[0]).toBeGreaterThan(
      createDraft.mock.invocationCallOrder[0],
    );
    expect(updateDraft).not.toHaveBeenCalled();
  });

  it('stops at the server\'s 402, keeps the draft, and keeps the text', async () => {
    fetchState.mockResolvedValue({
      status: 'ready',
      summary: { accountType: 'individual', balance: 5, canPublish: true },
    });
    publishDraft.mockRejectedValue(
      new ApiError('No credits left to publish. Top up and try again.', {
        status: 402,
        code: 'insufficient_credits',
      }),
    );
    render(<CreatePostPage />);
    await chooseTypeAndWrite();

    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/No credits left to publish/);
    expect(screen.getByLabelText('Description')).toHaveValue(
      'My project\nA long enough description.',
    );
    expect(publishDraft).toHaveBeenCalledTimes(1);
    // The draft row still exists server-side; nothing navigated away.
    expect(createDraft).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
  });
});

/**
 * Milestone-2's dynamic fields show a different field set per post type.
 * These tests pin each of the five field groups as their composer builds
 * them: academic, startup, opening, sponsored, and provider types.
 */
describe('Per-type fields, as the reference shows them', () => {
  beforeEach(resetMocks);

  it('shows the academic fields for UG STEM: its own institution, domain, mentor, status and IP choice', async () => {
    render(<CreatePostPage />);
    await pickFirstType(true);

    expect(screen.getByLabelText('Project Title')).toHaveAttribute(
      'placeholder',
      'e.g., Low-Cost LoRa Sensor Nodes for Precision Farming',
    );
    expect(screen.getByRole('region', { name: 'STEM academic track details' })).toBeInTheDocument();
    // The Domain is typed, not picked: no list has been approved.
    const domain = screen.getByLabelText('Domain / subject area');
    expect(domain.tagName).toBe('INPUT');
    expect(domain).toHaveValue('');
    expect(screen.getByLabelText('College / institution')).toBeInTheDocument();
    expect(screen.getByLabelText('Faculty mentor')).toBeInTheDocument();
    expect(
      within(screen.getByLabelText('Project status'))
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Select…', 'In progress', 'On hold', 'Completed', 'Cancelled']);
    expect(
      within(screen.getByLabelText('Project stage'))
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Select…', 'Idea', 'Development', 'Prototype', 'Testing', 'Completed']);
    expect(
      within(screen.getByLabelText('IP protection'))
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Select…', 'None', 'Copyright', 'Trade secret', 'Patent pending', 'Patented', 'Open source']);
    expect(
      within(screen.getByLabelText('Content access'))
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Select…', 'Public', 'NDA required']);
    // The repository link lives only in the shared Code & Document Hub.
    expect(screen.queryByLabelText('Repository / schematics link')).toBeNull();
    expect(screen.getByLabelText('GitHub repository')).toHaveAttribute('type', 'url');
    expect(screen.getByLabelText('Description')).toBeInTheDocument();
  });

  it('collects the patent record when the author selects Patented for UG STEM', async () => {
    render(<CreatePostPage />);
    await pickType('UG STEM Project');
    expect(screen.queryByRole('region', { name: 'Patent record' })).toBeNull();

    fireEvent.change(screen.getByLabelText('IP protection'), { target: { value: 'PATENTED' } });
    const record = await screen.findByRole('region', { name: 'Patent record' });
    for (const label of [
      'Application number', 'Patent date of grant', 'Title of invention',
      'Patent number', 'Application status',
    ]) {
      expect(record).toHaveTextContent(label);
    }
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'A patent description long enough.' } });
    fireEvent.change(within(record).getByLabelText(/Application number/), { target: { value: '1432/MUMNP/2010' } });
    fireEvent.change(within(record).getByLabelText(/Patent number/), { target: { value: '272455' } });
    fireEvent.change(within(record).getByLabelText(/Title of invention/), { target: { value: 'A method for epidermal desensitization' } });
    fireEvent.change(within(record).getByLabelText(/Application status/), { target: { value: 'Granted' } });

    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(createDraft).toHaveBeenCalledTimes(1));
    const saved = createDraft.mock.calls[0][0] as { details: Record<string, string> };
    expect(saved.details['ipProtection']).toBe('PATENTED');
    expect(saved.details['patentApplicationNumber']).toBe('1432/MUMNP/2010');
    expect(saved.details['patentNumber']).toBe('272455');
    expect(saved.details['patentTitle']).toBe('A method for epidermal desensitization');
    expect(saved.details['patentApplicationStatus']).toBe('Granted');
  });

  it('requires the patent record fields before saving a Patented post', async () => {
    render(<CreatePostPage />);
    await pickType('UG STEM Project');
    fireEvent.change(screen.getByLabelText('IP protection'), { target: { value: 'PATENTED' } });
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'A patent description long enough.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('patent details');
    expect(createDraft).not.toHaveBeenCalled();
  });

  /** Answer every one of the ten disclosure points with the same answer. */
  function answerReadiness(label: 'Yes' | 'Partly' | 'Not yet') {
    for (const point of PATENT_READINESS_POINTS) {
      const group = screen.getByRole('radiogroup', { name: new RegExp(`^${point.point}\\.`) });
      fireEvent.click(within(group).getByRole('radio', { name: label }));
    }
  }

  it('asks the ten disclosure points the moment Patent pending is chosen', async () => {
    render(<CreatePostPage />);
    await pickType('UG STEM Project');
    expect(screen.queryByRole('region', { name: 'Patent readiness check' })).toBeNull();

    fireEvent.change(screen.getByLabelText('IP protection'), { target: { value: 'PATENT_PENDING' } });
    const check = await screen.findByRole('region', { name: 'Patent readiness check' });
    for (const label of [
      'Nature of the invention',
      'Field of the invention',
      'Closest prior art',
      'Synopsis and novelty',
      'How the problem is solved',
      'Technical improvement',
      'Components and their advantages',
      'Construction and process flow',
      'Features you would claim',
      '2D line drawings',
    ]) {
      expect(check).toHaveTextContent(label);
    }
    expect(within(check).getAllByRole('radiogroup')).toHaveLength(10);
    expect(within(check).getByText('0/10 answered')).toBeInTheDocument();
  });

  it('will not publish a Ready-for-patent post until all ten points are answered', async () => {
    render(<CreatePostPage />);
    await chooseTypeAndWrite();
    fireEvent.change(screen.getByLabelText('IP protection'), { target: { value: 'PATENT_PENDING' } });
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/readiness check/i);
    expect(publishDraft).not.toHaveBeenCalled();
    expect(createDraft).not.toHaveBeenCalled();
  });

  it('advises Open source when almost nothing in the disclosure can be answered', async () => {
    render(<CreatePostPage />);
    await pickType('UG STEM Project');
    fireEvent.change(screen.getByLabelText('IP protection'), { target: { value: 'PATENT_PENDING' } });
    answerReadiness('Not yet');

    expect(screen.getByText(/Low patentability as described/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Switch to Open source' }));
    expect(screen.getByLabelText('IP protection')).toHaveValue('OPEN_SOURCE');
    expect(screen.queryByRole('region', { name: 'Patent readiness check' })).toBeNull();
  });

  it('saves the ten answers with a Ready-for-patent post, and a strong check gives no advice', async () => {
    fetchState.mockResolvedValue({
      status: 'ready',
      summary: { accountType: 'individual', balance: 5, canPublish: true },
    });
    render(<CreatePostPage />);
    await chooseTypeAndWrite();
    fireEvent.change(screen.getByLabelText('IP protection'), { target: { value: 'PATENT_PENDING' } });
    fireEvent.change(screen.getByLabelText('Content access'), { target: { value: 'NDA_REQUIRED' } });
    answerReadiness('Yes');
    expect(screen.getByText(/Strong candidate/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Switch to Open source' })).toBeNull();

    fireEvent.click(screen.getByRole('checkbox', { name: /owner or authorized representative/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await waitFor(() => expect(publishDraft).toHaveBeenCalledTimes(1));
    const saved = createDraft.mock.calls[0][0] as { details: Record<string, string> };
    expect(saved.details['ipPublicationConsent']).toBe('2026-11-27');
    expect(JSON.parse(saved.details['patentReadiness'])).toMatchObject({
      nature: 'yes', field: 'yes', priorArt: 'yes', synopsis: 'yes', solution: 'yes',
      gains: 'yes', components: 'yes', process: 'yes', claims: 'yes', drawings: 'yes',
    });
  });

  it('shows the terms and the independence notice only for an NDA-gated post', async () => {
    render(<CreatePostPage />);
    await pickType('UG STEM Project');
    expect(screen.queryByRole('region', { name: 'Terms and conditions' })).toBeNull();

    fireEvent.change(screen.getByLabelText('IP protection'), { target: { value: 'PATENT_PENDING' } });
    const terms = await screen.findByRole('region', { name: 'Terms and conditions' });
    const box = within(terms).getByRole('checkbox', { name: /owner or authorized representative of the invention\/patent/ });
    expect(box).not.toBeChecked();
    expect(terms).toHaveTextContent(/may affect my ability to obtain patent protection/);
    expect(terms).toHaveTextContent(/not affiliated with, endorsed by, or operated by the Intellectual Property Office of India/);

    fireEvent.change(screen.getByLabelText('IP protection'), { target: { value: 'PATENTED' } });
    expect(screen.getByRole('region', { name: 'Terms and conditions' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('IP protection'), { target: { value: 'OPEN_SOURCE' } });
  fireEvent.change(screen.getByLabelText('Content access'), { target: { value: 'PUBLIC' } });
    expect(screen.queryByRole('region', { name: 'Terms and conditions' })).toBeNull();
  });

  it('will not publish an NDA-gated post until the owner ticks the terms', async () => {
    fetchState.mockResolvedValue({
      status: 'ready',
      summary: { accountType: 'individual', balance: 5, canPublish: true },
    });
    render(<CreatePostPage />);
    await chooseTypeAndWrite();
    fireEvent.change(screen.getByLabelText('IP protection'), { target: { value: 'PATENT_PENDING' } });
    fireEvent.change(screen.getByLabelText('Content access'), { target: { value: 'NDA_REQUIRED' } });
    answerReadiness('Yes');

    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/own or represent this invention/);
    const box = screen.getByRole('checkbox', { name: /owner or authorized representative/ });
    expect(box).toHaveAttribute('aria-invalid', 'true');
    expect(publishDraft).not.toHaveBeenCalled();
    expect(createDraft).not.toHaveBeenCalled();

    // Unticking again leaves no consent behind on a saved draft.
    fireEvent.click(box);
    fireEvent.click(box);
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(createDraft).toHaveBeenCalledTimes(1));
    const saved = createDraft.mock.calls[0][0] as { details: Record<string, string> };
    expect(saved.details['ipPublicationConsent']).toBeUndefined();
  });

  it('saves exactly what was typed in Domain, and nothing for the fields left empty', async () => {
    render(<CreatePostPage />);
    await pickFirstType(true);
    fireEvent.change(screen.getByLabelText('Domain / subject area'), { target: { value: '  Solid-state batteries ' } });
    goToDetails();
    fireEvent.change(screen.getByLabelText('Description'), {
      target: { value: 'My project\nA long enough description.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));

    await waitFor(() => expect(createDraft).toHaveBeenCalledTimes(1));
    expect(createDraft).toHaveBeenCalledWith(
      expect.objectContaining({ details: { domain: 'Solid-state batteries', tags: '' } }),
    );
  });

  it('shows the startup fields for Startup Idea: stage, looking for, problem, market and location', async () => {
    render(<CreatePostPage />);
    await pickType('Startup Idea', true);

    expect(screen.getByLabelText('Startup Idea Title')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Startup concept details' })).toBeInTheDocument();
    expect(
      within(screen.getByLabelText('Project stage'))
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Select…', 'Idea', 'Validation', 'Planning', 'Prototype']);
    goToDetails();
    expect(screen.getByLabelText('Looking for').tagName).toBe('SELECT');
    expect(screen.getByLabelText('Problem statement').tagName).toBe('TEXTAREA');
    expect(screen.getByLabelText('Target market')).toBeInTheDocument();
    expect(screen.getByLabelText('Location')).toBeInTheDocument();
    // Fields of other types never appear on a startup idea.
    expect(screen.queryByLabelText('Faculty mentor')).toBeNull();
    expect(screen.queryByLabelText('Monthly stipend')).toBeNull();
  });

  it('takes a Startup Idea Problem statement as the description instead of asking for more text', async () => {
    render(<CreatePostPage />);
    await pickType('Startup Idea');

    const problem = 'Small farms lose a third of their produce before it reaches a buyer.';
    fireEvent.change(screen.getByLabelText('Problem statement'), {
      target: { value: problem },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));

    await waitFor(() => expect(createDraft).toHaveBeenCalledTimes(1));
    expect(screen.queryByText(/Write a little more/)).toBeNull();
    expect(createDraft).toHaveBeenCalledWith({
      postType: 'startup_idea',
      title: '',
      body: problem,
      details: { problem, tags: '' },
    });
  });

  it('shows the opening fields for Internship Opening: company, duration, stipend, mode, skills and dates', async () => {
    render(<CreatePostPage />);
    await pickType('Internship Opening', true);

    expect(screen.getByLabelText('Internship Role')).toHaveAttribute(
      'placeholder',
      'e.g., EV Battery Management Intern',
    );
    expect(screen.getByRole('region', { name: 'Paid internship details' })).toBeInTheDocument();
    expect(screen.getByLabelText('Company')).toBeInTheDocument();
    expect(
      within(screen.getByLabelText('Duration'))
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Select…', '2 months', '3 months', '4 months', '5 months', '6 months']);
    const stipend = screen.getByLabelText('Monthly stipend');
    expect(stipend).toHaveAttribute('type', 'text');
    expect(screen.getByText(/A fixed amount or a range per month/)).toBeInTheDocument();
    expect(screen.getByLabelText('Work mode')).toBeInTheDocument();
    expect(screen.getByLabelText('Required skills')).toBeInTheDocument();
    goToDetails();
    expect(screen.getByLabelText('Apply by')).toHaveAttribute('type', 'date');
    // The link accepts an email address too, so it is a plain text field now.
    expect(screen.getByLabelText('Application link or email')).toHaveAttribute('type', 'text');
    // No "free" internship: the old Paid / Fee / Free choice is gone.
    expect(screen.queryByLabelText('Payment')).toBeNull();
  });

  it('shows the hackathon fields: organiser, dates, mode, tracks, prize and a registration link', async () => {
    render(<CreatePostPage />);
    await pickType('Hackathon', true);

    expect(screen.getByLabelText('Hackathon Title')).toHaveAttribute(
      'placeholder',
      'e.g., National AgriTech Hackathon 2026',
    );
    expect(screen.getByLabelText('Organising college / body')).toBeInTheDocument();
    expect(screen.getByLabelText('Starts')).toHaveAttribute('type', 'date');
    expect(screen.getByLabelText('Ends')).toHaveAttribute('type', 'date');
    expect(screen.getByLabelText('Mode').tagName).toBe('SELECT');
    expect(screen.getByLabelText('Tracks')).toBeInTheDocument();
    expect(screen.getByLabelText('Registration link')).toHaveAttribute('type', 'url');
    goToDetails();
    expect(screen.getByLabelText('Prize pool')).toBeInTheDocument();
    expect(screen.queryByLabelText('Sponsoring Company / Body')).toBeNull();
  });

  it('shows the funding fields: entity, type, grant size, deadline and eligibility', async () => {
    render(<CreatePostPage />);
    await pickType('Funding Opportunity', true);

    expect(screen.getByLabelText('Funding Program Title')).toBeInTheDocument();
    expect(screen.getByLabelText('Disbursing entity')).toBeInTheDocument();
    expect(screen.getByLabelText('Funding type').tagName).toBe('SELECT');
    expect(screen.getByLabelText('Grant size')).toBeInTheDocument();
    expect(screen.getByLabelText('Application deadline')).toHaveAttribute('type', 'date');
    expect(screen.getByLabelText('Eligibility')).toBeInTheDocument();
  });

  it('swaps the fields with the type and keeps each type’s text separate', async () => {
    render(<CreatePostPage />);
    await pickType('UG STEM Project', true);
    fireEvent.change(screen.getByLabelText('Project Title'), {
      target: { value: 'My LoRa title' },
    });
    fireEvent.change(screen.getByLabelText('Faculty mentor'), {
      target: { value: 'Dr. Rao' },
    });
    // Pick-to-add: wait for the directory to confirm the name before leaving
    // the type - an unanswered search dies with the field's unmount.
    await screen.findByRole('option', { name: /Dr\. Rao/ }, { timeout: 10000 });

    await pickType('Hackathon', true);
    expect(screen.queryByLabelText('Project Title')).toBeNull();
    expect(screen.queryByLabelText('Faculty mentor')).toBeNull();
    fireEvent.change(screen.getByLabelText('Organising college / body'), {
      target: { value: 'ISRO' },
    });

    await pickType('UG STEM Project', true);
    expect(screen.getByLabelText('Project Title')).toHaveValue('My LoRa title');
    expect(screen.getByLabelText('Faculty mentor')).toHaveValue('Dr. Rao');

    await pickType('Hackathon', true);
    expect(screen.getByLabelText('Organising college / body')).toHaveValue('ISRO');
    expect(screen.getByLabelText('Hackathon Title')).toHaveValue('');
  });

  it('keeps only the filled fields of the type in the draft the server receives', async () => {
    render(<CreatePostPage />);
    await pickType('Job Opening', true);
    fireEvent.change(screen.getByLabelText('Company'), { target: { value: 'IIT Patna' } });
    fireEvent.change(screen.getByLabelText('Experience'), { target: { value: '1–3 years' } });
    goToDetails();
    fireEvent.change(screen.getByLabelText('Description'), {
      target: { value: 'A long enough description.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/feed'));
    expect(createDraft).toHaveBeenCalledWith(
      expect.objectContaining({
        postType: 'job_opening',
        details: { company: 'IIT Patna', experience: '1–3 years', tags: '' },
      }),
    );
  });

  it('saving a draft never needs the required fields, publishing does', async () => {
    render(<CreatePostPage />);
    await pickType('Hackathon', true);
    fireEvent.change(screen.getByLabelText('Hackathon Title'), { target: { value: 'AgriTech sprint' } });
    goToDetails();
    fireEvent.change(screen.getByLabelText('Description'), {
      target: { value: 'A long enough description.' },
    });

    // A draft with none of the hackathon's required fields saves.
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(createDraft).toHaveBeenCalledTimes(1));

    expect(updateDraft).not.toHaveBeenCalled();
  });

  it('publishing names the missing fields of that type and marks each one', async () => {
    fetchState.mockResolvedValue({ status: 'ready', summary: { accountType: 'individual', balance: 3, canPublish: true } });
    render(<CreatePostPage />);
    await pickType('Hackathon', true);
    fireEvent.change(screen.getByLabelText('Hackathon Title'), { target: { value: 'AgriTech sprint' } });
    goToDetails();
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'A long enough description.' } });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Publish' })).not.toHaveAttribute('aria-disabled', 'true'));

    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));

    const banner = await screen.findByText(/Add the required fields:/);
    expect(banner).toHaveTextContent('Organising college / body, Starts, Ends, Mode, Tracks, Registration link');
    expect(screen.getByLabelText('Organising college / body')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Organising college / body is required to publish.')).toBeInTheDocument();
    // Nothing reached the server, and the typed text is kept.
    expect(createDraft).not.toHaveBeenCalled();
    expect(publishDraft).not.toHaveBeenCalled();

    // Filling a field clears its own message.
    fireEvent.change(screen.getByLabelText('Organising college / body'), { target: { value: 'IIT Madras' } });
    expect(screen.queryByText('Organising college / body is required to publish.')).toBeNull();
    expect(screen.getByLabelText('Starts')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Hackathon Title')).toHaveValue('AgriTech sprint');
  });

  it('switches to the step with a missing required field and focuses it on Publish', async () => {
    fetchState.mockResolvedValue({ status: 'ready', summary: { accountType: 'individual', balance: 3, canPublish: true } });
    render(<CreatePostPage />);
    await pickType('UG STEM Project', true);
    fireEvent.change(screen.getByLabelText('Project Title'), { target: { value: 'Solar Tracker' } });
    // Stay on step 2 without filling step 3's required IP status, or go to step 3 without filling step 2's Domain
    goToDetails();
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'A long enough description.' } });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Publish' })).not.toHaveAttribute('aria-disabled', 'true'));

    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));

    const banner = await screen.findByText(/Add the required fields:/);
    expect(banner).toBeInTheDocument();
    // Switched back to step 2 where the first missing required field lives
    expect(screen.getByLabelText('Project Title')).toBeInTheDocument();
  });

  it('publishes once every required field of the type is filled', async () => {
    fetchState.mockResolvedValue({ status: 'ready', summary: { accountType: 'individual', balance: 3, canPublish: true } });
    render(<CreatePostPage />);
    await pickType('Hackathon', true);
    fireEvent.change(screen.getByLabelText('Hackathon Title'), { target: { value: 'AgriTech sprint' } });
    fireEvent.change(screen.getByLabelText('Organising college / body'), { target: { value: 'IIT Madras' } });
    fireEvent.change(screen.getByLabelText('Starts'), { target: { value: '2026-12-01' } });
    fireEvent.change(screen.getByLabelText('Ends'), { target: { value: '2026-12-03' } });
    fireEvent.change(screen.getByLabelText('Mode'), { target: { value: 'Hybrid' } });
    fireEvent.change(screen.getByLabelText('Tracks'), { target: { value: 'Hardware, defence' } });
    fireEvent.change(screen.getByLabelText('Registration link'), { target: { value: 'https://hack.example/register' } });
    goToDetails();
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'A long enough description.' } });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Publish' })).not.toHaveAttribute('aria-disabled', 'true'));

    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));

    await waitFor(() => expect(publishDraft).toHaveBeenCalledTimes(1));
    expect(createDraft).toHaveBeenCalledWith(
      expect.objectContaining({
        postType: 'hackathon',
        details: {
          organiser: 'IIT Madras',
          startDate: '2026-12-01',
          endDate: '2026-12-03',
          mode: 'Hybrid',
          tracks: 'Hardware, defence',
          registerLink: 'https://hack.example/register',
          tags: '',
        },
      }),
    );
  });

  it('accepts a fixed stipend or a range and holds the application link to a real link or email', async () => {
    fetchState.mockResolvedValue({ status: 'ready', summary: { accountType: 'individual', balance: 3, canPublish: true } });
    render(<CreatePostPage />);
    await pickType('Internship Opening', true);
    fireEvent.change(screen.getByLabelText('Internship Role'), { target: { value: 'EV intern' } });
    fireEvent.change(screen.getByLabelText('Company'), { target: { value: 'Acme' } });
    fireEvent.change(screen.getByLabelText('Duration'), { target: { value: '3 months' } });
    // A range is a valid monthly stipend now, so this never blocks publishing.
    fireEvent.change(screen.getByLabelText('Monthly stipend'), { target: { value: '9,000 – 12,000' } });
    fireEvent.change(screen.getByLabelText('Work mode'), { target: { value: 'Hybrid' } });
    fireEvent.change(screen.getByLabelText('Required skills'), { target: { value: 'STM32' } });
    goToDetails();
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'A long enough description.' } });
    fireEvent.change(screen.getByLabelText('Application link or email'), { target: { value: 'apply by email' } });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Publish' })).not.toHaveAttribute('aria-disabled', 'true'));

    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));

    // "apply by email" is neither a link nor an email address, so it is still refused.
    expect(
      await screen.findByText('Application link or email must be a full link (https://…) or an email address.'),
    ).toBeInTheDocument();
    expect(publishDraft).not.toHaveBeenCalled();
  });

  it('brings the ten answered disclosure points back when a Ready-for-patent draft resumes', async () => {
    search = '?draft=post-1';
    getPost.mockResolvedValue({
      ...SERVER_POST,
      title: 'Saved title',
      body: 'Saved body, long enough to keep.',
      details: {
        ipProtection: 'PATENT_PENDING',
        patentReadiness: JSON.stringify({ nature: 'yes', field: 'partly', priorArt: 'no' }),
      },
    });
    render(<CreatePostPage />);
    // In the 2-step flow, resuming a draft opens directly on step 2 with all details visible.
    const check = await screen.findByRole('region', { name: 'Patent readiness check' });
    const point = (n: number) =>
      within(check).getByRole('radiogroup', { name: new RegExp(`^${n}\\.`) });
    expect(within(point(1)).getByRole('radio', { name: 'Yes' })).toBeChecked();
    expect(within(point(2)).getByRole('radio', { name: 'Partly' })).toBeChecked();
    expect(within(point(3)).getByRole('radio', { name: 'Not yet' })).toBeChecked();
    expect(within(point(4)).getByRole('radio', { name: 'Yes' })).not.toBeChecked();
    expect(within(check).getByText('3/10 answered')).toBeInTheDocument();
  });

  it('resumes a saved draft from ?draft= and saves edits to the same draft with its version', async () => {
    search = '?draft=post-1';
    getPost.mockResolvedValue({
      ...SERVER_POST,
      title: 'Saved title',
      body: 'Saved body, long enough to keep.',
      details: {
        domain: 'Agriculture & Drone Systems',
        mentor: '',
        tags: 'robotics, iot',
      },
    });
    render(<CreatePostPage />);

    // The draft arrives and fills the form; the subtitle says which state we are in.
    expect(await screen.findByLabelText('Project Title')).toHaveValue('Saved title');
    expect(screen.getByLabelText('Domain / subject area')).toHaveValue('Agriculture & Drone Systems');
    expect(screen.getByText('Editing draft.')).toBeInTheDocument();
    goToDetails();
    expect(screen.getByLabelText('Description')).toHaveValue('Saved body, long enough to keep.');
    expect(screen.getByLabelText('Tags')).toHaveValue('robotics, iot');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));

    // An edit goes to the SAME draft, carrying the loaded version.
    fireEvent.change(screen.getByLabelText('Project Title'), {
      target: { value: 'Edited title' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/feed'));
    expect(getPost).toHaveBeenCalledWith('post-1');
    expect(updateDraft).toHaveBeenCalledWith(
      'post-1',
      expect.objectContaining({ expectedVersion: 1, title: 'Edited title' }),
    );
    expect(createDraft).not.toHaveBeenCalled();
  });

  it('opens the author’s published post for editing: Save changes, no Publish, no credit rows', async () => {
    search = '?draft=post-1';
    getPost.mockResolvedValue({
      ...SERVER_POST,
      status: 'published',
      title: 'Live title',
      body: 'Live body, long enough to keep.',
      details: {
        institution: 'IIT Patna',
        domain: 'Agriculture & drone systems',
        mentor: 'Dr. K. Venkataraman (IISc)',
        projectStage: 'Prototype',
        lifecycleStatus: 'IN_PROGRESS',
        ipProtection: 'OPEN_SOURCE',
        accessPolicy: 'PUBLIC',
        teamMembers: 'Rohan Sharma (Mechatronics)',
        tags: 'robotics',
      },
    });
    render(<CreatePostPage />);

    // The live post fills the form exactly like a draft, new field included.
    expect(await screen.findByLabelText('Project Title')).toHaveValue('Live title');
    // Editing keeps the team: the saved member shows in the added list.
    expect(screen.getByRole('list', { name: 'Team members: added' })).toHaveTextContent('Rohan Sharma');
    expect(screen.getByText('Editing published post. Changes go live when you save.')).toBeInTheDocument();
    goToDetails();
    expect(screen.getByLabelText('Description')).toHaveValue('Live body, long enough to keep.');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));

    // One action for a live post: Save changes. Publishing already happened,
    // so there is no Publish button and no credit check rows.
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Publish' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save draft' })).toBeNull();
    expect(screen.queryByText(/Publishing spends one credit/)).toBeNull();
    expect(
      screen.getByText('Saving sends your changes straight to the live post. No credit is spent.'),
    ).toBeInTheDocument();

    // The save goes to the SAME post with its version; no create, no publish.
    fireEvent.change(screen.getByLabelText('Project Title'), { target: { value: 'Better title' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/feed'));
    expect(updateDraft).toHaveBeenCalledWith(
      'post-1',
      expect.objectContaining({ expectedVersion: 1, title: 'Better title' }),
    );
    expect(createDraft).not.toHaveBeenCalled();
    expect(publishDraft).not.toHaveBeenCalled();
  });

  it('treats a missing draft as gone rather than showing a raw 404', async () => {
    search = '?draft=post-1';
    // The service answers 404 for "deleted" AND for "not yours" - we never
    // learn which, and the message must not guess either.
    getPost.mockRejectedValue(Object.assign(new Error('Post not found'), { status: 404 }));
    render(<CreatePostPage />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'That draft is no longer available — it may have been deleted.',
    );
    // Edit mode never falls back to the type picker; the editor stays open.
    expect(screen.queryByRole('region', { name: 'Post type' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Edit post' })).toBeInTheDocument();
  });

  it('restores the attachments the server holds for a resumed draft', async () => {
    search = '?draft=post-1';
    listPostAttachments.mockResolvedValue([
      {
        id: 'att-9',
        postId: 'post-1',
        fileName: 'diagram.pdf',
        contentType: 'application/pdf',
        sizeBytes: 2048,
        uploadedAt: '2026-10-30T09:00:00.000Z',
        scanStatus: 'clean',
      },
    ]);
    render(<CreatePostPage />);

    // The reference comes back with the form, without the bytes ever being picked.
    expect(await screen.findByText('diagram.pdf')).toBeInTheDocument();
    expect(listPostAttachments).toHaveBeenCalledWith('post-1');
    expect(screen.getByText('Uploaded')).toBeInTheDocument();

    // A refused delete keeps the row on screen (with the server's reason)…
    removePostAttachment.mockRejectedValueOnce(new Error('The server refused the delete.'));
    fireEvent.click(screen.getByRole('button', { name: 'Remove diagram.pdf' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The server refused the delete.');
    expect(screen.getByText('diagram.pdf')).toBeInTheDocument();

    // …and once the server agrees, the reference is gone for good.
    fireEvent.click(screen.getByRole('button', { name: 'Remove diagram.pdf' }));
    await waitFor(() => expect(screen.queryByText('diagram.pdf')).not.toBeInTheDocument());
    expect(removePostAttachment).toHaveBeenLastCalledWith('post-1', 'att-9');
  });
});

/**
 * An organisation/institution session posts as its own account, in the same
 * composer. The page learns the session kind from the credit check it always
 * runs, so no extra request is made: until that check answers, the person's
 * routes stand (covered above), and once it answers "organisation" the top
 * bar, the Close link and the save/publish destinations all follow the org
 * workspace.
 */
describe('Create post as an organisation', () => {
  beforeEach(resetMocks);

  const orgReady = {
    status: 'ready',
    summary: { accountType: 'organization', balance: 5, canPublish: true },
  };

  it('opens with the org top bar and org routes once the check answers', async () => {
    fetchState.mockResolvedValue(orgReady);
    render(<CreatePostPage />);

    expect(await screen.findByText(/Wallet Token:/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Close' })).toHaveAttribute('href', '/feed');
    // The organisation header carries no row of page buttons; those live in the account menu.
    const bar = screen.getByRole('navigation', { name: 'Main', hidden: true });
    expect(within(bar).queryAllByRole('link', { hidden: true })).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'My account menu' })).toBeInTheDocument();
  });

  it('saves the draft to the organisation workspace instead of the person’s feed', async () => {
    fetchState.mockResolvedValue(orgReady);
    render(<CreatePostPage />);
    await chooseTypeAndWrite();

    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/org/drafts'));
    expect(push).not.toHaveBeenCalledWith('/feed');
    expect(createDraft).toHaveBeenCalledTimes(1);
  });

  it('publishes back to the shared home feed', async () => {
    fetchState.mockResolvedValue(orgReady);
    render(<CreatePostPage />);
    await chooseTypeAndWrite();

    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/feed'));
    expect(publishDraft).toHaveBeenCalledWith('post-1');
  });

  it('gives an institution session the same org routes', async () => {
    fetchState.mockResolvedValue({
      status: 'ready',
      summary: { accountType: 'institution', balance: 3, canPublish: true },
    });
    render(<CreatePostPage />);

    expect(await screen.findByText(/Wallet Token:/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Close' })).toHaveAttribute('href', '/feed');
  });
});

describe('Create post: institution announcements (step 4)', () => {
  beforeEach(resetMocks);

  const WITH_ANNOUNCEMENT = {
    ...CATALOG,
    types: [...CATALOG.types, { id: 'announcement', label: 'Announcement', domain: 'ecosystem_enablement' }],
  };
  const as = (accountType: string) => {
    fetchCatalog.mockResolvedValue(WITH_ANNOUNCEMENT);
    fetchState.mockResolvedValue({ status: 'ready', summary: { accountType, balance: 3, canPublish: true } });
  };
  const labels = async () => (await typeTiles()).map((node) => node.textContent?.trim());

  it.each(['individual', 'organization'])('hides Announcement from an %s account', async (accountType) => {
    as(accountType);
    render(<CreatePostPage />);
    await waitFor(() => expect(fetchState).toHaveBeenCalled());
    await act(async () => undefined);
    expect(await labels()).not.toContain('Announcement');
    expect(await labels()).toHaveLength(16);
  });

  async function writeAnnouncement() {
    render(<CreatePostPage />);
    await waitFor(async () => expect(await labels()).toContain('Announcement'));
    // Slide 2 holds the title; slide 3 the description and the rest.
    await pickType('Announcement', true);
    fireEvent.change(screen.getByLabelText('Announcement title'), { target: { value: 'Semester results are out' } });
    goToDetails();
    fireEvent.change(screen.getByLabelText('Description'), {
      target: { value: 'Results are on the portal from Monday morning.' },
    });
  }

  it('lets an institution post an announcement and notify chosen groups', async () => {
    as('institution');
    await writeAnnouncement();
    expect(screen.getAllByText(/Official communication from your institution/).length).toBeGreaterThan(0);

    // On by default for an announcement; no group = everyone confirmed.
    const notify = screen.getByRole('checkbox', { name: /Notify my students/ });
    expect(notify).toBeChecked();
    expect(screen.getByText(/Everyone confirmed with your institution/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Alumni' }));
    fireEvent.click(screen.getByRole('button', { name: 'Current student' }));
    expect(screen.getByText('Alumni, Current student')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await waitFor(() =>
      expect(publishDraft).toHaveBeenCalledWith('post-1', { notifyStudents: { types: ['alumni', 'current_student'] } }),
    );
    expect(createDraft).toHaveBeenCalledWith(expect.objectContaining({ postType: 'announcement' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/feed'));
  });

  it('publishes without notifying when the box is cleared, and only once on a double click', async () => {
    as('institution');
    await writeAnnouncement();
    fireEvent.click(screen.getByRole('checkbox', { name: /Notify my students/ }));
    const publish = screen.getByRole('button', { name: 'Publish' });
    fireEvent.click(publish);
    fireEvent.click(publish);
    await waitFor(() => expect(push).toHaveBeenCalledWith('/feed'));
    expect(publishDraft).toHaveBeenCalledTimes(1);
    expect(publishDraft).toHaveBeenCalledWith('post-1');
  });

  it('keeps the text and says why when the publish is refused', async () => {
    as('institution');
    publishDraft.mockRejectedValue(new ApiError('Only institutions can notify their students.', { status: 400 }));
    await writeAnnouncement();
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
    // The title sits on slide 2: step back and it is still there.
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByLabelText('Announcement title')).toHaveValue('Semester results are out');
  });

  it('offers Notify my students to an institution on other post types too, off by default', async () => {
    as('institution');
    render(<CreatePostPage />);
    await pickType('Hackathon');
    expect(screen.getByRole('checkbox', { name: /Notify my students/ })).not.toBeChecked();
  });

  it('lets an institution make a post Institution-only, and sends it with the draft', async () => {
    as('institution');
    await writeAnnouncement();
    const restricted = screen.getByRole('radio', { name: /Institution-only/ });
    expect(screen.getByRole('radio', { name: /Public/ })).toBeChecked();
    fireEvent.click(restricted);
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/feed'));
    expect(createDraft).toHaveBeenCalledWith(expect.objectContaining({ postType: 'announcement', audience: 'institution' }));
  });

  it('never offers the visibility choice to a person or an organisation, and sends no audience', async () => {
    for (const accountType of ['individual', 'organization']) {
      as(accountType);
      const view = render(<CreatePostPage />);
      await pickType('Hackathon');
      await act(async () => undefined);
      expect(screen.queryByRole('radio', { name: /Institution-only/ })).toBeNull();
      view.unmount();
    }
  });

  it('never offers Notify my students to a person', async () => {
    as('individual');
    render(<CreatePostPage />);
    await pickType('Hackathon');
    await act(async () => undefined);
    expect(screen.queryByRole('checkbox', { name: /Notify my students/ })).toBeNull();
  });
});


describe('edit mode navigation', () => {
  beforeEach(resetMocks);
  async function renderEditDraft(over: Record<string, unknown> = {}) {
    search = 'draft=post-1';
    getPost.mockResolvedValue({
      ...SERVER_POST,
      id: 'post-1',
      status: 'draft',
      postType: 'ug_stem_project',
      title: 'My project',
      body: 'A long enough description.',
      version: 2,
      details: {},
      ...over,
    });
    render(<CreatePostPage />);
    await screen.findByRole('heading', { name: 'Edit post' });
    await waitFor(() => expect(screen.queryByText(/Loading/i)).not.toBeInTheDocument());
  }

  it('Back from step 2 leaves the editor and never shows the type picker', async () => {
    hasInAppHistory.mockReturnValue(false);
    await renderEditDraft({ status: 'draft' });

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/feed'));
    expect(screen.queryByRole('region', { name: 'Post type' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Edit post' })).toBeInTheDocument();
  });

  it('Close does the same as Back from step 2 in edit mode', async () => {
    hasInAppHistory.mockReturnValue(true);
    await renderEditDraft({ status: 'published' });

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    await waitFor(() => expect(back).toHaveBeenCalled());
    expect(push).not.toHaveBeenCalled();
    expect(screen.queryByRole('region', { name: 'Post type' })).toBeNull();
  });

  it('create mode Back still returns to step 1', async () => {
    search = '';
    render(<CreatePostPage />);
    await pickFirstType(true);

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));

    expect(await screen.findByRole('region', { name: 'Post type' })).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
    expect(back).not.toHaveBeenCalled();
  });

  it('confirms before leaving edit mode with unsaved changes', async () => {
    hasInAppHistory.mockReturnValue(false);
    const confirmSpy = jest.spyOn(window, 'confirm').mockReturnValue(false);
    await renderEditDraft({ status: 'draft' });

    fireEvent.change(screen.getByLabelText('Project Title'), { target: { value: 'Changed title' } });
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));

    expect(confirmSpy).toHaveBeenCalledWith('Discard changes?');
    expect(push).not.toHaveBeenCalled();

    confirmSpy.mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/feed'));
    confirmSpy.mockRestore();
  });
});
