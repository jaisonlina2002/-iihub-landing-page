import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { ApiError } from '@/lib/api/client';
import CreatePostPage from './page';

const push = jest.fn();
let search = '';
jest.mock('next/navigation', () => ({
  usePathname: () => '/create',
  useRouter: () => ({ push }),
  useSearchParams: () => new URLSearchParams(search),
}));
jest.mock('@/components/app/useMe', () => ({
  useMe: () => ({ me: { username: 'asha', avatarUrl: '' }, error: null }),
}));

jest.mock('@/lib/posts/credits', () => ({
  ...jest.requireActual('@/lib/posts/credits'),
  fetchCreditState: jest.fn(),
  topUpRoute: jest.fn(),
}));

// The catalog comes from PST-02, never a hardcoded list, so the tests feed
// the page the agreed 15 types and 4 domains.
jest.mock('@/lib/api/posts', () => ({
  fetchPostCatalog: jest.fn(),
}));

// Drafts and publishing go through the real PST-05 routes; the tests answer
// with a server-shaped post and assert what the page sent.
jest.mock('@/lib/api/drafts', () => ({
  ...jest.requireActual('@/lib/api/drafts'),
  createDraft: jest.fn(),
  updateDraft: jest.fn(),
  publishDraft: jest.fn(),
}));

// The resume path (?draft=<id>) reads the draft through the S5-frontend
// client; only getPost is used by this screen.
jest.mock('@/lib/posts/api', () => ({
  getPost: jest.fn(),
}));

// Attachment bytes never leave the test runner; only the wiring is checked.
jest.mock('@/lib/api/post-attachments', () => ({
  uploadPostAttachment: jest.fn(),
  listPostAttachments: jest.fn(),
  removePostAttachment: jest.fn(),
}));

// The real page fetch calls land here; tests choose the credit answer per case.
const fetchState = jest.requireMock('@/lib/posts/credits').fetchCreditState as jest.Mock;
const maybeRoute = jest.requireMock('@/lib/posts/credits').topUpRoute as jest.Mock;
const fetchCatalog = jest.requireMock('@/lib/api/posts').fetchPostCatalog as jest.Mock;
const createDraft = jest.requireMock('@/lib/api/drafts').createDraft as jest.Mock;
const updateDraft = jest.requireMock('@/lib/api/drafts').updateDraft as jest.Mock;
const publishDraft = jest.requireMock('@/lib/api/drafts').publishDraft as jest.Mock;
const getPost = jest.requireMock('@/lib/posts/api').getPost as jest.Mock;
const uploadPostAttachment = jest.requireMock('@/lib/api/post-attachments')
  .uploadPostAttachment as jest.Mock;
const listPostAttachments = jest.requireMock('@/lib/api/post-attachments')
  .listPostAttachments as jest.Mock;
const removePostAttachment = jest.requireMock('@/lib/api/post-attachments')
  .removePostAttachment as jest.Mock;

const CATALOG = {
  types: [
    { id: 'ug_stem_project', label: 'UG STEM Project', domain: 'academic_research' },
    { id: 'pg_project', label: 'PG Project', domain: 'academic_research' },
    { id: 'thesis', label: 'Thesis', domain: 'academic_research' },
    { id: 'research_paper', label: 'Research Paper', domain: 'academic_research' },
    { id: 'startup_idea', label: 'Startup Idea', domain: 'ventures_innovation' },
    { id: 'startup_venture', label: 'Startup Venture', domain: 'ventures_innovation' },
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

/** What PST-05 answers back (docs/post-drafts-publish.md "post shape"). */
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
 * The catalog tiles live in milestone-2's radiogroup; waiting for it also
 * waits for the fetch (and the preselect). The type's own <select> fields
 * carry options too, so tile queries must stay scoped or they resolve
 * against the wrong widget.
 */
async function typeTiles() {
  const group = await screen.findByRole('radiogroup', { name: 'Post type' });
  return within(group).getAllByRole('radio');
}


/** Choose a category card, then the type pill inside it (types are shown per category). */
async function pickType(label: string) {
  await typeTiles();
  const type = CATALOG.types.find((t) => t.label === label)!;
  const domain = CATALOG.domains.find((d) => d.id === type.domain)!;
  const categories = screen.getByRole('radiogroup', { name: 'Post category' });
  fireEvent.click(within(categories).getByRole('radio', { name: domain.label }));
  const group = screen.getByRole('radiogroup', { name: 'Post type' });
  fireEvent.click(within(group).getByRole('radio', { name: label }));
}

/** Pick the first catalog tile, then fill the fields several cases share. */
async function chooseTypeAndWrite() {
  fireEvent.click((await typeTiles())[0]);
  fireEvent.change(screen.getByLabelText('Project Title'), {
    target: { value: 'My project' },
  });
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
}

describe('Create post', () => {
  beforeEach(resetMocks);

  it('asks for a post type, then for some text, before saving', async () => {
    render(<CreatePostPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Choose what you are posting.');

    fireEvent.click((await typeTiles())[0]);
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
    fireEvent.click((await typeTiles())[0]);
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
      details: { domain: '', mentor: '', tags: '' },
    });
    // localStorage no longer holds drafts: the server copy is the only one.
    expect(window.localStorage.getItem('iihub.postDrafts.v1')).toBeNull();
  });

  it('opens as milestone-2\'s dialog: heading, Close link to Home, the full catalog', async () => {
    render(<CreatePostPage />);
    expect(screen.getByRole('heading', { name: 'Create a Post' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Close' })).toHaveAttribute('href', '/feed');
    expect(await typeTiles()).toHaveLength(4);
    expect(
      within(screen.getByRole('radiogroup', { name: 'Post category' })).getAllByRole('radio'),
    ).toHaveLength(4);
  });

  it('shows the checking state first, and stays out of credit things while the API is silent', async () => {
    let answer!: (value: { status: string }) => void;
    fetchState.mockImplementation(
      () => new Promise((resolve) => (answer = resolve as typeof answer)),
    );
    render(<CreatePostPage />);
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
    await waitFor(() =>
      expect(screen.getByText('Individual balance: 5 credits.')).toBeInTheDocument(),
    );
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Publish' })).toHaveAttribute(
      'aria-disabled',
      'false',
    );
  });

  it('names the account side so the two balances never mix (TC_POST_007 per-side balance)', async () => {
    fetchState.mockResolvedValue({
      status: 'ready',
      summary: { accountType: 'organization', balance: 2, canPublish: true },
    });
    render(<CreatePostPage />);
    await waitFor(() =>
      expect(screen.getByText('Organization balance: 2 credits.')).toBeInTheDocument(),
    );
  });

  it('shows all post types at zero credits and keeps drafting free (TC_POST_007 zero balance)', async () => {
    fetchState.mockResolvedValue({
      status: 'ready',
      summary: { accountType: 'individual', balance: 0, canPublish: false },
    });
    render(<CreatePostPage />);

    expect((await typeTiles()).length).toBeGreaterThan(2);

    await waitFor(() => expect(screen.getByLabelText('Credits')).toBeInTheDocument());
    expect(screen.getByText('You are out of credits')).toBeInTheDocument();
    expect(screen.getByText(/top up to publish\./i)).toBeInTheDocument();
    expect(screen.getByText('Top up is coming soon.'));

    // The credit action is disabled and explained; drafting itself still works.
    // The first type is preselected like milestone-2's modal, so Save draft
    // runs and stops on the description rule instead of on the type.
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
    await waitFor(() => expect(screen.getByText('Individual balance: 2 credits.')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        /No credits left to publish.*Your text is safe;/i,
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
      .mockResolvedValueOnce({ status: 'unreachable', message: 'Cannot reach the API' });
    render(<CreatePostPage />);
    await chooseTypeAndWrite();

    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        /Could not verify credits: the API cannot be reached/,
      ),
    );
    expect(screen.getByLabelText('Description')).toHaveValue(
      'My project\nA long enough description.',
    );
    expect(publishDraft).not.toHaveBeenCalled();
  });

  it('shows the server message when the publish re-check fails outright', async () => {
    fetchState
      .mockResolvedValueOnce({ status: 'ready', summary: { accountType: 'individual', balance: 2, canPublish: true } })
      .mockResolvedValueOnce({ status: 'error', message: 'API responded with 500 Server stopped' });
    render(<CreatePostPage />);
    await chooseTypeAndWrite();

    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(/the server said: API responded with 500/i),
    );
    expect(publishDraft).not.toHaveBeenCalled();
  });

  it('names a session-expired check without blocking the composer', async () => {
    fetchState.mockResolvedValue({ status: 'expired' });
    render(<CreatePostPage />);
    expect(
      await screen.findByText('Your session has ended. Sign in again to see your credit balance.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeEnabled();
  });

  it('names a network-failure check without blocking the composer', async () => {
    fetchState.mockResolvedValue({
      status: 'unreachable',
      message: 'Cannot reach the API',
    });
    render(<CreatePostPage />);
    expect(
      await screen.findByText('Could not check credits — the API cannot be reached right now.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeEnabled();
  });

  it('hands a server-error check to the screen with its message', async () => {
    fetchState.mockResolvedValue({
      status: 'error',
      message: 'API responded with 500 Server stopped',
    });
    render(<CreatePostPage />);
    expect(
      await screen.findByText('Could not check credits: API responded with 500 Server stopped'),
    ).toBeInTheDocument();
  });

  it('shows the catalog failure with a reason, then loads the types on retry', async () => {
    fetchCatalog.mockRejectedValueOnce(new Error('API responded with 500 Internal Server Error'));
    render(<CreatePostPage />);

    expect(
      await screen.findByText(/Could not load the post types: API responded with 500/),
    ).toBeInTheDocument();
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
    fireEvent.click((await typeTiles())[0]);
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
    await typeTiles();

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
    await typeTiles();
    const input = screen.getByLabelText('Tags');
    expect(input).toHaveAttribute('placeholder', 'robotics, iot, agriculture');

    // Milestone-2's box sits below the attachments box, in the agreed order.
    const attachments = screen.getByRole('heading', { name: 'Attachments' });
    expect(
      input.compareDocumentPosition(attachments) & Node.DOCUMENT_POSITION_PRECEDING,
    ).toBe(Node.DOCUMENT_POSITION_PRECEDING);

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
    const input = screen.getByLabelText('Choose files');
    const file = new File(['x'], 'notes.pdf', { type: 'application/pdf' });
    fireEvent.change(input, { target: { files: [file] } });
    expect(screen.getByText('Ready to upload')).toBeInTheDocument();

    fireEvent.click((await typeTiles())[0]);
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
      details: { domain: '', mentor: '', tags: '' },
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

  it('shows the academic fields for UG STEM: titled title, a free-text domain, mentor', async () => {
    render(<CreatePostPage />);
    fireEvent.click((await typeTiles())[0]);

    expect(screen.getByLabelText('Project Title')).toHaveAttribute(
      'placeholder',
      'e.g., Low-Cost LoRa Sensor Nodes...',
    );
    // The Domain is typed, not picked: no list has been approved, so no list is
    // shown and nothing is preselected or saved unless the person writes it.
    const domain = screen.getByLabelText('Domain');
    expect(domain.tagName).toBe('INPUT');
    expect(domain).toHaveValue('');
    expect(domain).toHaveAttribute('placeholder', 'Domain / Subject Area...');
    expect(within(document.body).queryByRole('option', { name: 'Agriculture & Drone Systems' })).toBeNull();
    expect(screen.getByLabelText('Mentor / Guide Name (Optional)')).toBeInTheDocument();
    expect(screen.getByLabelText('Description')).toBeInTheDocument();
  });

  it('saves exactly what was typed in Domain, and nothing when it is left empty', async () => {
    render(<CreatePostPage />);
    fireEvent.click((await typeTiles())[0]);
    fireEvent.change(screen.getByLabelText('Description'), {
      target: { value: 'My project\nA long enough description.' },
    });
    fireEvent.change(screen.getByLabelText('Domain'), { target: { value: '  Solid-state batteries ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));

    await waitFor(() => expect(createDraft).toHaveBeenCalledTimes(1));
    expect(createDraft).toHaveBeenCalledWith(
      expect.objectContaining({ details: expect.objectContaining({ domain: 'Solid-state batteries' }) }),
    );
  });

  it('shows the startup fields for Startup Idea: stage select + location', async () => {
    render(<CreatePostPage />);
    await pickType('Startup Idea');

    expect(screen.getByLabelText('Startup Idea Title')).toBeInTheDocument();
    expect(
      within(screen.getByLabelText('Stage'))
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Idea Stage', 'MVP / Prototype', 'Seed Funded', 'Growth Stage']);
    expect(screen.getByLabelText('Location (e.g., Bengaluru)')).toBeInTheDocument();
    // An academic-only field never appears on a startup type.
    expect(screen.queryByLabelText('Mentor / Guide Name (Optional)')).toBeNull();
  });

  it('shows the opening fields for Internship Opening: company, payment, rate, location', async () => {
    render(<CreatePostPage />);
    await pickType('Internship Opening');

    expect(screen.getByLabelText('Internship Role')).toHaveAttribute(
      'placeholder',
      'e.g., EV Battery Management Intern',
    );
    expect(screen.getByLabelText('Company / Organization')).toBeInTheDocument();
    expect(
      within(screen.getByLabelText('Payment'))
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Paid', 'Fee', 'Free']);
    expect(screen.getByLabelText('Stipend / Salary')).toBeInTheDocument();
    expect(screen.getByLabelText('Location')).toBeInTheDocument();
  });

  it('shows the sponsored fields for Hackathon: sponsor body + reward', async () => {
    render(<CreatePostPage />);
    await pickType('Hackathon');

    expect(screen.getByLabelText('Hackathon Title')).toHaveAttribute(
      'placeholder',
      'e.g., National AgriTech Hackathon 2026',
    );
    expect(screen.getByLabelText('Sponsoring Company / Body')).toBeInTheDocument();
    expect(screen.getByLabelText('Reward / Stipend')).toBeInTheDocument();
  });

  it('shows the provider fields for Funding Opportunity: provider + the availability line', async () => {
    render(<CreatePostPage />);
    await pickType('Funding Opportunity');

    expect(screen.getByLabelText('Funding Program Title')).toBeInTheDocument();
    expect(screen.getByLabelText('Provider / Organization Name')).toBeInTheDocument();
    expect(screen.getByLabelText('Amount / Location / Availability')).toBeInTheDocument();
  });

  it('swaps the fields with the type and keeps each type’s text separate', async () => {
    render(<CreatePostPage />);
    await pickType('UG STEM Project');
    fireEvent.change(screen.getByLabelText('Project Title'), {
      target: { value: 'My LoRa title' },
    });
    fireEvent.change(screen.getByLabelText('Mentor / Guide Name (Optional)'), {
      target: { value: 'Dr. Rao' },
    });

    await pickType('Hackathon');
    expect(screen.queryByLabelText('Project Title')).toBeNull();
    fireEvent.change(screen.getByLabelText('Sponsoring Company / Body'), {
      target: { value: 'ISRO' },
    });

    await pickType('UG STEM Project');
    expect(screen.getByLabelText('Project Title')).toHaveValue('My LoRa title');
    expect(screen.getByLabelText('Mentor / Guide Name (Optional)')).toHaveValue('Dr. Rao');

    await pickType('Hackathon');
    expect(screen.getByLabelText('Sponsoring Company / Body')).toHaveValue('ISRO');
    expect(screen.getByLabelText('Hackathon Title')).toHaveValue('');
  });

  it('keeps every per-type field in the draft the server receives', async () => {
    render(<CreatePostPage />);
    await pickType('Job Opening');
    fireEvent.change(screen.getByLabelText('Company / Organization'), {
      target: { value: 'IIT Patna' },
    });
    fireEvent.change(screen.getByLabelText('Description'), {
      target: { value: 'A long enough description.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/feed'));
    expect(createDraft).toHaveBeenCalledWith(
      expect.objectContaining({
        postType: 'job_opening',
        details: {
          company: 'IIT Patna',
          payment: 'Paid',
          rate: '',
          location: '',
          tags: '',
        },
      }),
    );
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
    expect(screen.getByLabelText('Description')).toHaveValue('Saved body, long enough to keep.');
    expect(screen.getByLabelText('Tags')).toHaveValue('robotics, iot');
    expect(screen.getByLabelText('Domain')).toHaveValue('Agriculture & Drone Systems');
    expect(screen.getByText('Editing your saved draft.')).toBeInTheDocument();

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

  it('refuses to open a post that is already published', async () => {
    search = '?draft=post-1';
    getPost.mockResolvedValue({ ...SERVER_POST, status: 'published' });
    render(<CreatePostPage />);

    expect(await screen.findByRole('alert')).toHaveTextContent('That post is already published.');
    // The form stays empty — nothing of a published post is put back on screen.
    expect(screen.getByLabelText('Project Title')).toHaveValue('');
    expect(getPost).toHaveBeenCalledWith('post-1');
  });

  it('treats a missing draft as gone rather than showing a raw 404', async () => {
    search = '?draft=post-1';
    // The service answers 404 for "deleted" AND for "not yours" — we never
    // learn which, and the message must not guess either.
    getPost.mockRejectedValue(Object.assign(new Error('Post not found'), { status: 404 }));
    render(<CreatePostPage />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'That draft is no longer available — it may have been deleted.',
    );
    // Not a dead end: the composer still accepts a brand-new post.
    expect(screen.getByLabelText('Project Title')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeEnabled();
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
    expect(screen.getByText('Uploaded — scan: clean.')).toBeInTheDocument();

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
