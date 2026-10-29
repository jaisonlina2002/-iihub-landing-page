import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { PostsError, createDraft, getPost, publishPost, updateDraft } from '@/lib/posts/api';
import CreatePostPage from './page';

const push = jest.fn();
let search = '';
jest.mock('next/navigation', () => ({
  usePathname: () => '/create',
  useRouter: () => ({ push }),
  useSearchParams: () => new URLSearchParams(search),
}));
jest.mock('@/lib/posts/api', () => ({
  ...jest.requireActual('@/lib/posts/api'),
  createDraft: jest.fn(),
  updateDraft: jest.fn(),
  getPost: jest.fn(),
  publishPost: jest.fn(),
}));

const createMock = createDraft as jest.Mock;
const updateMock = updateDraft as jest.Mock;
const getMock = getPost as jest.Mock;
const publishMock = publishPost as jest.Mock;

const saved = (overrides: Record<string, unknown> = {}) => ({
  id: 'draft-1',
  accountType: 'individual',
  postType: 'ug_stem_project',
  status: 'draft',
  title: 'My project',
  body: 'A long enough description.',
  details: { tags: ['ai', 'iot'], fields: {} },
  version: 1,
  publishedAt: null,
  createdAt: '2026-10-29T10:00:00.000Z',
  updatedAt: '2026-10-29T10:00:00.000Z',
  ...overrides,
});
jest.mock('@/components/app/useMe', () => ({
  useMe: () => ({ me: { username: 'asha', avatarUrl: '' }, error: null }),
}));

jest.mock('@/lib/posts/credits', () => ({
  ...jest.requireActual('@/lib/posts/credits'),
  fetchCreditState: jest.fn(),
  topUpRoute: jest.fn(),
}));

// The real page fetch calls land here; tests choose the credit answer per case.
const fetchState = jest.requireMock('@/lib/posts/credits').fetchCreditState as jest.Mock;
const maybeRoute = jest.requireMock('@/lib/posts/credits').topUpRoute as jest.Mock;

/** A choose-a-type + write step shared by several cases; values must survive it. */
async function chooseTypeAndWrite() {
  fireEvent.click(screen.getAllByRole('radio')[0]);
  fireEvent.change(screen.getByLabelText('Project Title'), { target: { value: 'My project' } });
  await waitFor(() => fireEvent.change(screen.getByLabelText('Description'), {
    target: { value: 'A long enough description.' },
  }));
  fireEvent.change(screen.getByLabelText('Tags'), { target: { value: 'AI, ai, iot' } });
}

describe('Create post', () => {
  beforeEach(() => {
    window.localStorage.clear();
    push.mockReset();
    fetchState.mockReset();
    fetchState.mockResolvedValue({ status: 'unknown' });
    maybeRoute.mockReset();
    maybeRoute.mockReturnValue(null);
    search = '';
    for (const mock of [createMock, updateMock, getMock, publishMock]) mock.mockReset();
    createMock.mockResolvedValue(saved());
    updateMock.mockResolvedValue(saved({ version: 2 }));
    publishMock.mockResolvedValue({ post: saved({ status: 'published' }), charged: true });
  });

  it('starts on the first post type, then asks for a title and some text, before saving', () => {
    render(<CreatePostPage />);
    expect(screen.getAllByRole('radio')[0]).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Add a title');
    fireEvent.change(screen.getByLabelText('Project Title'), { target: { value: 'My project' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/at least 10/);
    expect(push).not.toHaveBeenCalled();
    expect(createMock).not.toHaveBeenCalled();
  });

  it('saves a draft on the server and goes back to Home', async () => {
    render(<CreatePostPage />);
    fireEvent.click(screen.getAllByRole('radio')[0]);
    fireEvent.change(screen.getByLabelText('Project Title'), { target: { value: 'My project' } });
    fireEvent.change(screen.getByLabelText('Description'), {
      target: { value: 'A long enough description.' },
    });
    fireEvent.change(screen.getByLabelText('Tags'), { target: { value: 'AI, ai, iot' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/home'));
    expect(createMock).toHaveBeenCalledWith({
      postType: 'ug_stem_project',
      title: 'My project',
      body: 'A long enough description.',
      details: { tags: ['ai', 'iot'], fields: {} },
    });
    expect(publishMock).not.toHaveBeenCalled();
  });

  it('keeps the typing and says why when the draft could not be saved', async () => {
    createMock.mockRejectedValue(new PostsError('Cannot reach the server. Check your connection.'));
    render(<CreatePostPage />);
    await chooseTypeAndWrite();
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot reach the server');
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Description')).toHaveValue('A long enough description.');
  });

  it('resumes a saved draft from ?draft= and saves edits to the same draft with its version', async () => {
    search = 'draft=draft-1';
    getMock.mockResolvedValue(saved({ postType: 'hackathon', title: 'Saved title', details: { tags: ['ev'], fields: { sponsor: 'DST' } } }));
    render(<CreatePostPage />);

    expect(await screen.findByDisplayValue('Saved title')).toBeInTheDocument();
    expect(screen.getByLabelText('Tags')).toHaveValue('ev');
    expect(screen.getAllByRole('radio').find((r) => r.getAttribute('aria-checked') === 'true')).toHaveTextContent('Hackathon');

    fireEvent.change(screen.getByLabelText('Hackathon Title'), { target: { value: 'Edited title' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));

    await waitFor(() => expect(updateMock).toHaveBeenCalledWith('draft-1', 1, expect.objectContaining({ postType: 'hackathon', title: 'Edited title' })));
    expect(createMock).not.toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith('/home');
  });

  it('does not open a post that is already published', async () => {
    search = 'draft=draft-1';
    getMock.mockResolvedValue(saved({ status: 'published' }));
    render(<CreatePostPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('already published');
  });

  it('publishes: saves the draft, then publishes it, then goes Home', async () => {
    fetchState.mockResolvedValue({ status: 'ready', summary: { accountType: 'individual', balance: 2, publishable: true } });
    render(<CreatePostPage />);
    await chooseTypeAndWrite();
    await waitFor(() => expect(screen.getByText('Individual balance: 2 credits.')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Publish Post' }));

    await waitFor(() => expect(publishMock).toHaveBeenCalledWith('draft-1'));
    expect(createMock).toHaveBeenCalledTimes(1);
    expect(createMock.mock.invocationCallOrder[0]).toBeLessThan(publishMock.mock.invocationCallOrder[0]);
    await waitFor(() => expect(push).toHaveBeenCalledWith('/home'));
  });

  it('asks for a title and description before publishing, and calls nothing', async () => {
    render(<CreatePostPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Publish Post' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('before publishing');
    expect(createMock).not.toHaveBeenCalled();
    expect(publishMock).not.toHaveBeenCalled();
  });

  it('keeps the post as a draft and shows the balance when the server answers 402', async () => {
    publishMock.mockRejectedValue(new PostsError('No credits left to publish.', 402, { code: 'insufficient_credits', balance: 0 }));
    render(<CreatePostPage />);
    await chooseTypeAndWrite();
    fireEvent.click(screen.getByRole('button', { name: 'Publish Post' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/saved as a draft; top up/i);
    expect(createMock).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
    expect(await screen.findByText('You are out of credits')).toBeInTheDocument();
    expect(screen.getByLabelText('Description')).toHaveValue('A long enough description.');
  });

  it('names what is missing when the server answers 422', async () => {
    publishMock.mockRejectedValue(new PostsError('not complete', 422, { missing: ['body'] }));
    render(<CreatePostPage />);
    await chooseTypeAndWrite();
    fireEvent.click(screen.getByRole('button', { name: 'Publish Post' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Complete the body');
  });

  it('says nothing was published when the draft changed elsewhere (409)', async () => {
    updateMock.mockRejectedValue(new PostsError('stale', 409));
    search = 'draft=draft-1';
    getMock.mockResolvedValue(saved());
    render(<CreatePostPage />);
    await screen.findByDisplayValue('My project');
    fireEvent.click(screen.getByRole('button', { name: 'Publish Post' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/changed somewhere else.*nothing was published/i);
    expect(publishMock).not.toHaveBeenCalled();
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
      summary: { accountType: 'individual', balance: 5, publishable: true },
    });
    render(<CreatePostPage />);
    await waitFor(() =>
      expect(screen.getByText('Individual balance: 5 credits.')).toBeInTheDocument(),
    );
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Publish Post' })).toHaveAttribute(
      'aria-disabled',
      'false',
    );
  });

  it('names the account side so the two balances never mix (TC_POST_007 per-side balance)', async () => {
    fetchState.mockResolvedValue({
      status: 'ready',
      summary: { accountType: 'organization', balance: 2, publishable: true },
    });
    render(<CreatePostPage />);
    await waitFor(() =>
      expect(screen.getByText('Organization balance: 2 credits.')).toBeInTheDocument(),
    );
  });

  it('shows all post types at zero credits and keeps drafting free (TC_POST_007 zero balance)', async () => {
    fetchState.mockResolvedValue({
      status: 'ready',
      summary: { accountType: 'individual', balance: 0, publishable: false },
    });
    render(<CreatePostPage />);

    expect(screen.getAllByRole('radio')).toHaveLength(15);

    await waitFor(() => expect(screen.getByLabelText('Credits')).toBeInTheDocument());
    expect(screen.getByText('You are out of credits')).toBeInTheDocument();
    expect(screen.getByText(/top up to publish\./i)).toBeInTheDocument();
    expect(screen.getByText('Top up is coming soon.'));

    // The credit action is disabled and explained; drafting itself still works.
    expect(screen.getByRole('button', { name: 'Publish Post' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('You are out of credits — publishing needs a credit.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Add a title');
  });

  it('reaches the approved top-up route only when one is approved (TC_POST_007 CTA href)', async () => {
    fetchState.mockResolvedValue({
      status: 'ready',
      summary: { accountType: 'individual', balance: 0, publishable: false },
    });
    maybeRoute.mockReturnValue('/credits/top-up');
    render(<CreatePostPage />);
    const link = await screen.findByRole('link', { name: 'Top up credits' });
    expect(link).toHaveAttribute('href', '/credits/top-up');
  });

  it('shows no link and no href when the top-up route is unset (TC_POST_007 unset route)', async () => {
    fetchState.mockResolvedValue({
      status: 'ready',
      summary: { accountType: 'individual', balance: 0, publishable: false },
    });
    maybeRoute.mockReturnValue(null);
    render(<CreatePostPage />);
    await waitFor(() => expect(screen.getByLabelText('Credits')).toBeInTheDocument());
    expect(screen.queryByRole('link', { name: /top up/i })).not.toBeInTheDocument();
    expect(screen.getByText('Top up is coming soon.')).toBeInTheDocument();
  });

  it('re-checks with the server on publish and keeps the typing when the balance is stale (TC_POST_007 stale balance)', async () => {
    fetchState
      .mockResolvedValueOnce({ status: 'ready', summary: { accountType: 'individual', balance: 2, publishable: true } })
      .mockResolvedValueOnce({ status: 'ready', summary: { accountType: 'individual', balance: 0, publishable: false } });
    render(<CreatePostPage />);
    await chooseTypeAndWrite();
    await waitFor(() => expect(screen.getByText('Individual balance: 2 credits.')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Publish Post' }));

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        /No credits left to publish.*Your text is safe;/i,
      ),
    );
    // Nothing the person typed was discarded.
    expect(screen.getByLabelText('Description')).toHaveValue(
      'A long enough description.',
    );
    expect(screen.getByLabelText('Tags')).toHaveValue('AI, ai, iot');
  });

  it('reports a session expiry from the publish re-check and keeps the typing', async () => {
    fetchState
      .mockResolvedValueOnce({ status: 'ready', summary: { accountType: 'individual', balance: 2, publishable: true } })
      .mockResolvedValueOnce({ status: 'expired' });
    render(<CreatePostPage />);
    await chooseTypeAndWrite();

    fireEvent.click(screen.getByRole('button', { name: 'Publish Post' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(/Your session has ended\./i),
    );
    expect(screen.getByLabelText('Description')).toHaveValue(
      'A long enough description.',
    );
  });

  it('still lets the server decide when the credit re-check cannot be read', async () => {
    fetchState
      .mockResolvedValueOnce({ status: 'ready', summary: { accountType: 'individual', balance: 2, publishable: true } })
      .mockResolvedValueOnce({ status: 'unreachable', message: 'Cannot reach the API' });
    render(<CreatePostPage />);
    await chooseTypeAndWrite();

    fireEvent.click(screen.getByRole('button', { name: 'Publish Post' }));
    await waitFor(() => expect(publishMock).toHaveBeenCalledWith('draft-1'));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/home'));
  });

  it('shows the server message when publishing fails outright, and keeps the text', async () => {
    publishMock.mockRejectedValue(new PostsError('Something went wrong. Please try again.', 500));
    render(<CreatePostPage />);
    await chooseTypeAndWrite();
    fireEvent.click(screen.getByRole('button', { name: 'Publish Post' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong');
    expect(screen.getByLabelText('Description')).toHaveValue('A long enough description.');
  });

  it('names a session-expired pre-flight without blocking the composer', async () => {
    fetchState.mockResolvedValue({ status: 'expired' });
    render(<CreatePostPage />);
    expect(
      await screen.findByText('Your session has ended. Sign in again to see your credit balance.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeEnabled();
  });

  it('names a network-failure pre-flight without blocking the composer', async () => {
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

  it('hands a server-error pre-flight to the screen with its message', async () => {
    fetchState.mockResolvedValue({
      status: 'error',
      message: 'API responded with 500 Server stopped',
    });
    render(<CreatePostPage />);
    expect(
      await screen.findByText('Could not check credits: API responded with 500 Server stopped'),
    ).toBeInTheDocument();
  });
});
