import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';

import SearchPage from './page';

const push = jest.fn();
let query = '?q=asha';
jest.mock('next/navigation', () => ({
  usePathname: () => '/search',
  useRouter: () => ({ push }),
  useSearchParams: () => new URLSearchParams(query),
}));

jest.mock('@/shared/layout/AppShell', () => ({
  __esModule: true,
  default: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
jest.mock('@/features/relationship/components/ConnectButton', () => ({
  __esModule: true,
  default: ({ userId }: { userId: string }) => <button type="button">Connect {userId}</button>,
}));

const searchKind = jest.fn();
const suggestSearch = jest.fn();
jest.mock('@/features/profile/api/people', () => ({
  SEARCH_MIN_CHARS: 2,
  searchKind: (...a: unknown[]) => searchKind(...a),
  suggestSearch: (...a: unknown[]) => suggestSearch(...a),
}));

const person = (over = {}) => ({
  id: 'u1',
  fullName: 'Asha Rao',
  username: 'asha',
  avatarUrl: null,
  location: 'Chennai',
  personas: ['student'],
  ...over,
});

describe('Search', () => {
  beforeEach(() => {
    push.mockReset();
    searchKind.mockReset();
    suggestSearch.mockReset();
    suggestSearch.mockResolvedValue({ people: [], orgs: [], posts: [] });
    searchKind.mockResolvedValue({ items: [person()], nextCursor: null });
    query = '?q=asha';
  });

  it('shows result-row skeletons while a search runs, not a bare "Searching" line', async () => {
    let answer!: (value: unknown) => void;
    searchKind.mockReturnValue(new Promise((r) => (answer = r)));
    render(<SearchPage />);

    const skeleton = await screen.findByTestId('search-skeleton');
    expect(skeleton).toHaveAttribute('aria-busy', 'true');
    expect(skeleton).toHaveTextContent('Searching…');
    expect(screen.getAllByTestId('skeleton-row')).toHaveLength(5);

    answer({ items: [person()], nextCursor: null });
    expect(await screen.findByRole('link', { name: /Asha Rao/ })).toBeInTheDocument();
    expect(screen.queryByTestId('search-skeleton')).toBeNull();
  });

  it('lists people with a link to their profile and a Connect button', async () => {
    render(<SearchPage />);

    const link = await screen.findByRole('link', { name: /Asha Rao/ });
    expect(link).toHaveAttribute('href', '/profile/asha');
    expect(screen.getByText('Student')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Connect u1' })).toBeInTheDocument();
    expect(searchKind).toHaveBeenCalledWith('people', 'asha', { cursor: null, filters: {} });
  });

  it('asks for at least two characters instead of searching', async () => {
    query = '?q=a';
    render(<SearchPage />);

    expect(await screen.findByText(/Type at least 2 characters/)).toBeInTheDocument();
    expect(searchKind).not.toHaveBeenCalled();
  });

  it('says plainly when nothing matches', async () => {
    searchKind.mockResolvedValue({ items: [], nextCursor: null });
    render(<SearchPage />);

    expect(await screen.findByText(/No people found for/)).toBeInTheDocument();
  });

  it('shows the server message when the search fails', async () => {
    searchKind.mockRejectedValue(new Error('Search is down'));
    render(<SearchPage />);

    expect(await screen.findByRole('alert')).toHaveTextContent(/Search is down|could not|went wrong/i);
  });

  it('loads the next page with the cursor when Show more is pressed', async () => {
    searchKind.mockResolvedValueOnce({ items: [person()], nextCursor: 'c1' });
    searchKind.mockResolvedValueOnce({ items: [person({ id: 'u2', fullName: 'Asha Two', username: 'asha2' })], nextCursor: null });
    render(<SearchPage />);

    await userEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    expect(await screen.findByRole('link', { name: /Asha Two/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Asha Rao/ })).toBeInTheDocument();
    expect(searchKind).toHaveBeenLastCalledWith('people', 'asha', { cursor: 'c1', filters: {} });
  });

  it('sends the school, organisation and city filters with the search', async () => {
    render(<SearchPage />);
    await screen.findByRole('link', { name: /Asha Rao/ });

    await userEvent.type(screen.getByLabelText('City'), 'Pune');
    await userEvent.click(screen.getByRole('button', { name: 'Apply filters' }));

    await waitFor(() => expect(searchKind).toHaveBeenLastCalledWith('people', 'asha', { cursor: null, filters: { city: 'Pune' } }));
  });

  it('switches to posts and organisations with the tabs', async () => {
    render(<SearchPage />);
    await screen.findByRole('link', { name: /Asha Rao/ });

    await userEvent.click(screen.getByRole('tab', { name: 'Posts' }));
    expect(push).toHaveBeenCalledWith('/search?q=asha&kind=posts');
    await userEvent.click(screen.getByRole('tab', { name: 'Organisations' }));
    expect(push).toHaveBeenCalledWith('/search?q=asha&kind=orgs');
  });

  it('draws posts and organisations', async () => {
    query = '?q=solar&kind=posts';
    searchKind.mockResolvedValue({
      items: [{ id: 'p1', postType: 'ug_stem_project', title: 'Solar dryer', excerpt: 'Low cost', publishedAt: '2026-10-01T10:00:00.000Z', author: { displayName: 'Asha K', avatarUrl: null } }],
      nextCursor: null,
    });
    const { unmount } = render(<SearchPage />);
    expect(await screen.findByRole('link', { name: /Solar dryer/ })).toHaveAttribute('href', '/post/p1');
    unmount();

    query = '?q=solar&kind=orgs';
    searchKind.mockResolvedValue({
      items: [{ id: 'o1', kind: 'institution', name: 'Solar Institute', slug: 'solar-institute', logoUrl: null, city: 'Pune', verified: true }],
      nextCursor: null,
    });
    render(<SearchPage />);
    expect(await screen.findByRole('link', { name: /Solar Institute/ })).toHaveAttribute('href', '/institution/solar-institute');
  });

  it('submits what is typed to the same page', async () => {
    render(<SearchPage />);
    await screen.findByRole('link', { name: /Asha Rao/ });

    const field = screen.getByLabelText('Search people, posts and organisations');
    fireEvent.change(field, { target: { value: ' thesis ' } });
    fireEvent.submit(screen.getByRole('search'));
    expect(push).toHaveBeenCalledWith('/search?q=thesis');
  });
});
