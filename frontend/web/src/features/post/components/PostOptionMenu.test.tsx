import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import PostOptionsMenu from './PostOptionsMenu';
import { deletePost } from '@/features/post/api';

jest.mock('@/features/post/api', () => ({ deletePost: jest.fn() }));
const apiDelete = deletePost as jest.MockedFunction<typeof deletePost>;

beforeEach(() => apiDelete.mockReset());

const openMenu = () => fireEvent.click(screen.getByRole('button', { name: 'Post options' }));

describe('PostOptionsMenu', () => {
  it('offers Edit (to the editor) and Delete Post', () => {
    render(<PostOptionsMenu postId="p1" postTitle="Soil sensors" />);
    expect(screen.queryByRole('menu')).toBeNull();
    openMenu();
    const edit = screen.getByRole('menuitem', { name: 'Edit' });
    expect(edit).toHaveAttribute('href', '/create?draft=p1');
    expect(screen.getByRole('menuitem', { name: 'Delete Post' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: /Edit Project/ })).toBeNull();
  });

  it('asks before deleting, and Cancel deletes nothing', () => {
    render(<PostOptionsMenu postId="p1" postTitle="Soil sensors" />);
    openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete Post' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Delete this post?' });
    expect(dialog).toHaveTextContent('Are you sure you want to delete this post? This action cannot be undone.');
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(apiDelete).not.toHaveBeenCalled();
  });

  it('Escape closes the dialog without deleting', () => {
    render(<PostOptionsMenu postId="p1" postTitle="Soil sensors" />);
    openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete Post' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(apiDelete).not.toHaveBeenCalled();
  });

  it('hands the delete to the feed when it is given', async () => {
    const onDelete = jest.fn().mockResolvedValue(undefined);
    render(<PostOptionsMenu postId="p1" postTitle="Soil sensors" onDelete={onDelete} />);
    openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete Post' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Delete post' }));
    });
    expect(onDelete).toHaveBeenCalledWith('p1');
    expect(apiDelete).not.toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('on its own, calls the API and keeps the dialog open with the server’s words on failure', async () => {
    apiDelete.mockRejectedValueOnce(new Error('Only the author or an admin can delete this post.'));
    render(<PostOptionsMenu postId="p1" postTitle="Soil sensors" />);
    openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete Post' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Delete post' }));
    });
    expect(apiDelete).toHaveBeenCalledWith('p1');
    expect(await screen.findByRole('alert')).toHaveTextContent('Only the author or an admin can delete this post.');
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();

    apiDelete.mockResolvedValueOnce(undefined);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Delete post' }));
    });
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('draws the menu outside the card, so the card cannot cut it off', () => {
    render(
      <div data-testid="card" className="overflow-hidden">
        <PostOptionsMenu postId="p1" postTitle="Soil sensors" />
      </div>,
    );
    openMenu();
    const menu = screen.getByRole('menu');
    const card = screen.getByTestId('card');
    // The menu lives on the body, not inside the card: the card clips its own
    // corners, and the badge under the button would paint over it.
    expect(card.contains(menu)).toBe(false);
    expect(menu.className).toMatch(/fixed/);
    expect(menu.className).toMatch(/z-\[80\]/);
    // A solid menu: the options are never seen through anything.
    expect(menu.className).toMatch(/bg-white/);
    expect(menu.className).not.toMatch(/bg-white\/\d/);
  });

  it('never lets a click reach the card (the post must not open)', () => {
    const outer = jest.fn();
    render(
      <div onClick={outer}>
        <PostOptionsMenu postId="p1" postTitle="Soil sensors" />
      </div>,
    );
    openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete Post' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(outer).not.toHaveBeenCalled();
  });
});
