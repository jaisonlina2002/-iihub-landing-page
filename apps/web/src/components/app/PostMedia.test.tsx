import { fireEvent, render, screen, within } from '@testing-library/react';

import { attachmentUrl, type FeedPost } from '@/lib/api/feed';

import PostMedia from './PostMedia';

const base = { id: 'p1', postType: 'ug_stem_project', title: 'Soil', details: {} } as unknown as FeedPost;
const img = (id: string, clean = true) => ({ id, fileName: `${id}.jpg`, contentType: 'image/jpeg', sizeBytes: 2048, clean });
const doc = (id: string, name: string, type: string, clean = true) => ({ id, fileName: name, contentType: type, sizeBytes: 1536 * 1024, clean });
const media = (attachments: unknown[] | undefined, extra: Partial<FeedPost> = {}) =>
  render(<PostMedia post={{ ...base, ...extra, ...(attachments ? { attachments } : {}) } as FeedPost} />);

describe('PostMedia: whole pictures in the post, documents as the file count line', () => {
  it('shows one image whole: its own aspect ratio, never cropped', () => {
    media([img('a')]);
    const box = screen.getByTestId('post-images');
    const picture = within(box).getByRole('img');
    expect(picture).toHaveAttribute('src', attachmentUrl('p1', 'a'));
    expect(picture.className).toMatch(/object-contain/);
    expect(picture.className).not.toMatch(/object-cover/);
    expect(picture.className).toMatch(/h-auto/);
  });

  it('lays out three images as one wide tile and two below, each whole', () => {
    media([img('a'), img('b'), img('c')]);
    const buttons = within(screen.getByTestId('post-images')).getAllByRole('button');
    expect(buttons).toHaveLength(3);
    expect(buttons[0].parentElement?.className).toMatch(/col-span-2/);
    for (const picture of within(screen.getByTestId('post-images')).getAllByRole('img')) {
      expect(picture.className).toMatch(/object-contain/);
    }
  });

  it('opens a picture in the full-size viewer and closes it with Escape', () => {
    media([img('a'), img('b')]);
    fireEvent.click(screen.getByRole('button', { name: /View Picture 2 of 2/ }));
    const viewer = screen.getByRole('dialog', { name: 'Picture 2 of 2' });
    expect(within(viewer).getByRole('img')).toHaveAttribute('src', attachmentUrl('p1', 'b'));
    fireEvent.click(within(viewer).getByRole('button', { name: 'Previous picture' }));
    expect(within(viewer).getByRole('img')).toHaveAttribute('src', attachmentUrl('p1', 'a'));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows four tiles and "+N" for more than four images', () => {
    media(['a', 'b', 'c', 'd', 'e', 'f'].map((id) => img(id)));
    expect(within(screen.getByTestId('post-images')).getAllByRole('img')).toHaveLength(4);
    expect(screen.getByText('+2')).toBeInTheDocument();
  });

  it('counts a PDF and a DOCX as files attached, never as pictures', () => {
    media([doc('d1', 'Report.pdf', 'application/pdf'), doc('d2', 'Spec.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')]);
    expect(screen.queryByTestId('post-images')).toBeNull();
    expect(screen.getByText('2 files attached')).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('mixes both: the picture is drawn, the document is counted, nothing is linked', () => {
    media([img('a'), img('b', false), doc('d1', 'Report.pdf', 'application/pdf', false)]);
    expect(within(screen.getByTestId('post-images')).getAllByRole('img')).toHaveLength(1);
    expect(screen.getByText('1 file attached')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Open|Report/ })).toBeNull();
  });

  it('falls back to today’s cover picture and file count when the feed sends no list', () => {
    const { container, unmount } = media(undefined, { coverId: 'c1', attachmentCount: 3 });
    expect(container.querySelector('img')).toHaveAttribute('src', attachmentUrl('p1', 'c1'));
    expect(screen.getByText('3 files attached')).toBeInTheDocument();
    unmount();
    const second = media(undefined, { attachmentCount: 2 });
    expect(screen.getByText(/2 files attached/)).toBeInTheDocument();
    expect(second.container.querySelector('img')).toBeNull();
  });

  it('falls back to the file count when every file is still waiting for the scan', () => {
    // Nothing displayable yet (no clean image, no document): the count line
    // shows instead of nothing, exactly as a list-less card would.
    media([img('a', false)], { attachmentCount: 1 });
    expect(screen.queryByTestId('post-images')).toBeNull();
    expect(screen.getByText('1 file attached')).toBeInTheDocument();
  });

  it('treats a WEBP as a picture, not a document', () => {
    media([{ id: 'w1', fileName: 'poster.webp', contentType: 'image/webp', sizeBytes: 512, clean: true }]);
    expect(within(screen.getByTestId('post-images')).getAllByRole('img')).toHaveLength(1);
    expect(screen.queryByText(/files? attached/)).toBeNull();
  });
});
