import { fireEvent, render, screen } from '@testing-library/react';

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

describe('Create post', () => {
  beforeEach(() => {
    window.localStorage.clear();
    push.mockReset();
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
});
