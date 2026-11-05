import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';

import SearchPage from './page';

/**
 * Search reads the newest published posts and the newest approved pages, then
 * filters them in the browser (there is no search endpoint yet). These tests
 * pin what each state says — matches, nothing typed, no matches, a failed read
 * — and the scope line, so the page never claims more than it searched.
 */

const push = jest.fn();
let query = '?q=solar';
jest.mock('next/navigation', () => ({
  usePathname: () => '/search',
  useRouter: () => ({ push }),
  useSearchParams: () => new URLSearchParams(query),
}));

// The bar is not what this test is about; it brings its own session and credits.
jest.mock('@/components/app/AppShell', () => ({
  __esModule: true,
  default: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

jest.mock('@/lib/api/client', () => ({
  API_BASE_URL: 'http://api.test',
  ApiError: class extends Error {
    readonly status?: number;
    constructor(message: string, options: { status?: number } = {}) {
      super(message);
      this.status = options.status;
    }
  },
  apiClient: { get: jest.fn() },
}));

import { apiClient, ApiError } from '@/lib/api/client';

const get = apiClient.get as jest.Mock;

const post = (overrides: Record<string, unknown> = {}) => ({
  id: 'p1',
  postType: 'ug_stem_project',
  accountType: 'individual',
  title: 'Solar dryer thesis',
  excerpt: 'A low-cost solar dryer for small farms.',
  tags: ['thesis', 'energy'],
  publishedAt: '2026-10-01T10:00:00.000Z',
  author: { displayName: 'Asha K', avatarUrl: null, logoUrl: null, verified: false },
  details: { summary: 'Airflow study' },
  stats: { likes: 3, comments: 1, reshares: 0 },
  ...overrides,
});

const page = (overrides: Record<string, unknown> = {}) => ({
  kind: 'institution',
  slug: 'solar-institute',
  name: 'Solar Research Institute',
  type: 'Institute of national importance',
  city: 'Chennai',
  verified: true,
  logoUrl: null,
  ...overrides,
});

const feed = (posts: unknown[]) => ({ data: { posts, total: posts.length } });
const pages = (list: unknown[]) => ({ data: { pages: list } });

function serve({ posts = [post()], pageList = [page()] } = {}) {
  get.mockImplementation((url: string) => {
    if (url.startsWith('/api/feed')) return Promise.resolve(feed(posts));
    if (url.startsWith('/api/pages')) return Promise.resolve(pages(pageList));
    return Promise.reject(new Error(`unexpected ${url}`));
  });
}

describe('Search', () => {
  beforeEach(() => {
    push.mockReset();
    get.mockReset();
    query = '?q=solar';
    serve();
  });

  it('finds posts and pages, and says how many', async () => {
    render(<SearchPage />);

    await waitFor(() => expect(screen.getByText('2 results for “solar”')).toBeInTheDocument());
    expect(screen.getByRole('heading', { name: /Posts/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Institutes & organisations/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Solar dryer thesis/ })).toHaveAttribute('href', '/post/p1');
  });

  it('does not match a post that only shares a different word', async () => {
    serve({ posts: [post({ id: 'p2', title: 'Wind turbine study', excerpt: 'Blades and towers.' })], pageList: [] });
    query = '?q=solar';
    render(<SearchPage />);

    await waitFor(() => expect(screen.getByText('No matches for “solar”')).toBeInTheDocument());
    expect(screen.queryByRole('link', { name: /Wind turbine/ })).toBeNull();
  });

  it('asks what you are looking for when nothing is typed', async () => {
    query = '?q=';
    render(<SearchPage />);

    await waitFor(() => expect(screen.getByText('What are you looking for?')).toBeInTheDocument());
    expect(screen.queryByText(/results for/)).toBeNull();
  });

  it('states plainly how much of the platform it searched', async () => {
    render(<SearchPage />);

    await waitFor(() =>
      expect(screen.getByText(/Searching the 1 most recent published post and 1 page/)).toBeInTheDocument(),
    );
  });

  it('says the session ended instead of showing an empty result', async () => {
    get.mockImplementation((url: string) => {
      if (url.startsWith('/api/feed')) return Promise.reject(new ApiError('expired', { status: 401 }));
      return Promise.resolve(pages([]));
    });
    render(<SearchPage />);

    await waitFor(() => expect(screen.getByText('Your session has ended.')).toBeInTheDocument());
    expect(screen.getByRole('link', { name: 'Log in again' })).toHaveAttribute('href', '/login');
  });

  it('offers a retry when the posts cannot be read', async () => {
    get.mockImplementation((url: string) => {
      if (url.startsWith('/api/feed')) return Promise.reject(new ApiError('Could not reach the server.', { status: undefined }));
      return Promise.resolve(pages([]));
    });
    render(<SearchPage />);

    await waitFor(() => expect(screen.getByText('Could not reach the server.')).toBeInTheDocument());

    serve();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByText('2 results for “solar”')).toBeInTheDocument());
  });
});
