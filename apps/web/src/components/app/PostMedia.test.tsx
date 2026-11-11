import { render, screen, within } from '@testing-library/react';

import { attachmentUrl, type FeedPost } from '@/lib/api/feed';

import PostMedia from './PostMedia';

const base = { id: 'p1', postType: 'ug_stem_project', title: 'Soil', details: {} } as unknown as FeedPost;
const img = (id: string, clean = true) => ({ id, fileName: `${id}.jpg`, contentType: 'image/jpeg', sizeBytes: 2048, clean });
const doc = (id: string, name: string, type: string, clean = true) => ({ id, fileName: name, contentType: type, sizeBytes: 1536 * 1024, clean });
const media = (attachments: unknown[] | undefined, extra: Partial<FeedPost> = {}) =>
  render(<PostMedia post={{ ...base, ...extra, ...(attachments ? { attachments } : {}) } as FeedPost} caption="Field Prototype" />);

describe('PostMedia: pictures in the card, documents as the file count line', () => {
  it('shows one image full width with its caption', () => {
    media([img('a')]);
    const grid = screen.getByTestId('post-images');
    expect(within(grid).getAllByRole('img')).toHaveLength(1);
    expect(within(grid).getByRole('img')).toHaveAttribute('src', attachmentUrl('p1', 'a'));
    expect(grid).toHaveTextContent('Field Prototype');
  });

  it('lays out three images as one large and two stacked', () => {
    media([img('a'), img('b'), img('c')]);
    const links = within(screen.getByTestId('post-images')).getAllByRole('link');
    expect(links).toHaveLength(3);
    expect(links[0].className).toMatch(/row-span-2/);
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
    // The cover keeps alt="" (decorative), exactly as the card had it.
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
