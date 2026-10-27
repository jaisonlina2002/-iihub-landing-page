import { fireEvent, render, screen, waitFor } from '@testing-library/react';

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

describe('Create post', () => {
  beforeEach(() => {
    window.localStorage.clear();
    push.mockReset();
    fetchState.mockResolvedValue({ status: 'unknown' });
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

  it('stays out of credit things while the posts service is silent', async () => {
    fetchState.mockResolvedValue({ status: 'unknown' });
    render(<CreatePostPage />);
    await waitFor(() => expect(fetchState).toHaveBeenCalled());
    expect(screen.queryByLabelText('Credits')).not.toBeInTheDocument();
    expect(screen.queryByText(/You have/)).not.toBeInTheDocument();
  });

  it('shows the balance quietly when credits are fine (M2-5-PST-04A)', async () => {
    fetchState.mockResolvedValue({
      status: 'ready',
      summary: { credits: 5, postCost: 1, canPublish: true },
    });
    render(<CreatePostPage />);
    await waitFor(() =>
      expect(screen.getByText('You have 5 credits and publishing costs 1.')).toBeInTheDocument(),
    );
  });

  it('blocks publishing at zero credits and explains why (M2-5-PST-04A)', async () => {
    fetchState.mockResolvedValue({
      status: 'ready',
      summary: { credits: 0, postCost: 1, canPublish: false },
    });
    render(<CreatePostPage />);
    await waitFor(() => expect(screen.getByLabelText('Credits')).toBeInTheDocument());
    expect(screen.getByText('You are out of credits')).toBeInTheDocument();
    expect(screen.getByText(/top up to publish\./i)).toBeInTheDocument();
    expect(screen.getByText('Top up is coming soon.'));

    // The zero state explains; drafting itself must still work.
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Choose what you are posting.');
  });

  it('reaches the approved top-up route only when one is approved (M2-5-PST-04B)', async () => {
    fetchState.mockResolvedValue({
      status: 'ready',
      summary: { credits: 0, postCost: 1, canPublish: false },
    });
    maybeRoute.mockReturnValue('/credits/top-up');
    render(<CreatePostPage />);
    const link = await screen.findByRole('link', { name: 'Top up credits' });
    expect(link).toHaveAttribute('href', '/credits/top-up');
  });
});
