import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { loadDrafts } from '@/lib/posts/drafts';
import CreatePostPage from './page';

const push = jest.fn();
jest.mock('next/navigation', () => ({
  usePathname: () => '/create',
  useRouter: () => ({ push }),
}));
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
  fireEvent.click(screen.getByRole('button', { name: /choose post type/i }));
  fireEvent.click(screen.getAllByRole('option')[0]);
  await waitFor(() => fireEvent.change(screen.getByLabelText('What do you want to talk about?'), {
    target: { value: 'My project\nA long enough description.' },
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
  });

  it('asks for a post type, then for some text, before saving', () => {
    render(<CreatePostPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Choose what you are posting.');

    fireEvent.click(screen.getByRole('button', { name: /choose post type/i }));
    fireEvent.click(screen.getAllByRole('option')[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/at least 10/);
    expect(push).not.toHaveBeenCalled();
    expect(loadDrafts()).toHaveLength(0);
  });

  it('saves a draft and goes back to Home', () => {
    render(<CreatePostPage />);
    fireEvent.click(screen.getByRole('button', { name: /choose post type/i }));
    fireEvent.click(screen.getAllByRole('option')[0]);
    fireEvent.change(screen.getByLabelText('What do you want to talk about?'), {
      target: { value: 'My project\nA long enough description.' },
    });
    fireEvent.change(screen.getByLabelText('Tags'), { target: { value: 'AI, ai, iot' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));

    expect(push).toHaveBeenCalledWith('/home');
    expect(loadDrafts()[0]).toMatchObject({ title: 'My project', tags: ['ai', 'iot'] });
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
    expect(screen.getByRole('button', { name: 'Publish' })).toHaveAttribute(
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

    fireEvent.click(screen.getByRole('button', { name: /choose post type/i }));
    expect(screen.getAllByRole('option').length).toBeGreaterThan(10);

    await waitFor(() => expect(screen.getByLabelText('Credits')).toBeInTheDocument());
    expect(screen.getByText('You are out of credits')).toBeInTheDocument();
    expect(screen.getByText(/top up to publish\./i)).toBeInTheDocument();
    expect(screen.getByText('Top up is coming soon.'));

    // The credit action is disabled and explained; drafting itself still works.
    expect(screen.getByRole('button', { name: 'Publish' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('You are out of credits — publishing needs a credit.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Choose what you are posting.');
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

    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        /No credits left to publish.*Your text is safe;/i,
      ),
    );
    // Nothing the person typed was discarded.
    expect(screen.getByLabelText('What do you want to talk about?')).toHaveValue(
      'My project\nA long enough description.',
    );
    expect(screen.getByLabelText('Tags')).toHaveValue('AI, ai, iot');
  });

  it('reports a session expiry from the publish re-check and keeps the typing', async () => {
    fetchState
      .mockResolvedValueOnce({ status: 'ready', summary: { accountType: 'individual', balance: 2, publishable: true } })
      .mockResolvedValueOnce({ status: 'expired' });
    render(<CreatePostPage />);
    await chooseTypeAndWrite();

    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(/Your session has ended\./i),
    );
    expect(screen.getByLabelText('What do you want to talk about?')).toHaveValue(
      'My project\nA long enough description.',
    );
  });

  it('names the network failure on the publish re-check without losing the text', async () => {
    fetchState
      .mockResolvedValueOnce({ status: 'ready', summary: { accountType: 'individual', balance: 2, publishable: true } })
      .mockResolvedValueOnce({ status: 'unreachable', message: 'Cannot reach the API' });
    render(<CreatePostPage />);
    await chooseTypeAndWrite();

    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        /Could not verify credits: the API cannot be reached/,
      ),
    );
    expect(screen.getByLabelText('What do you want to talk about?')).toHaveValue(
      'My project\nA long enough description.',
    );
  });

  it('shows the server message when the publish re-check fails outright', async () => {
    fetchState
      .mockResolvedValueOnce({ status: 'ready', summary: { accountType: 'individual', balance: 2, publishable: true } })
      .mockResolvedValueOnce({ status: 'error', message: 'API responded with 500 Server stopped' });
    render(<CreatePostPage />);
    await chooseTypeAndWrite();

    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(/the server said: API responded with 500/i),
    );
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
