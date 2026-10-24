import { fireEvent, render, screen } from '@testing-library/react';

import { loadDrafts } from '@/lib/posts/drafts';
import CreatePostPage from './page';

const push = jest.fn();
jest.mock('next/navigation', () => ({
  usePathname: () => '/create',
  useRouter: () => ({ push }),
}));

describe('Create post', () => {
  beforeEach(() => {
    window.localStorage.clear();
    push.mockReset();
  });

  it('asks for a type, title and details before saving', () => {
    render(<CreatePostPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));

    expect(screen.getByText('Choose what you are posting.')).toBeInTheDocument();
    expect(screen.getByText(/title of at least 3/i)).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
    expect(loadDrafts()).toHaveLength(0);
  });

  it('saves a draft and opens the feed', () => {
    render(<CreatePostPage />);
    fireEvent.click(screen.getAllByRole('radio')[0]);
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'My project' } });
    fireEvent.change(screen.getByLabelText('Details'), { target: { value: 'A long enough description.' } });
    fireEvent.change(screen.getByLabelText(/Tags/), { target: { value: 'AI, ai, iot' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));

    expect(push).toHaveBeenCalledWith('/feed');
    const [draft] = loadDrafts();
    expect(draft).toMatchObject({ title: 'My project', tags: ['ai', 'iot'] });
  });
});
