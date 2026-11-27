import { fireEvent, render, screen, within } from '@testing-library/react';

import { attachmentImageUrl, attachmentSrcSet, attachmentUrl, type FeedPost } from '@/features/feed/api/feed';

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
    expect(picture).toHaveAttribute('src', attachmentImageUrl('p1', 'a', 480));
    expect(picture).toHaveAttribute('srcset', attachmentSrcSet('p1', 'a'));
    expect(picture.className).toMatch(/object-contain/);
    expect(picture.className).not.toMatch(/object-cover/);
    expect(picture.className).toMatch(/h-auto/);
  });

  it('lays two or more pictures out as a carousel, each whole', () => {
    media([img('a'), img('b'), img('c')]);
    const pictures = within(screen.getByTestId('post-images')).getAllByRole('img');
    expect(pictures).toHaveLength(3);
    for (const picture of pictures) {
      expect(picture.className).toMatch(/object-contain/);
      expect(picture.className).not.toMatch(/object-cover/);
      // The picture keeps its own shape: the post is as tall as the picture asks for.
      expect(picture.className).toMatch(/h-auto/);
    }
  });

  it('moves through the pictures with the arrows and the dots', () => {
    media([img('a'), img('b'), img('c')]);
    const box = screen.getByTestId('post-images');
    expect(within(box).getByRole('button', { name: 'Go to picture 1 of 3' })).toHaveAttribute('aria-current', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Next picture' }));
    expect(within(box).getByRole('button', { name: 'Go to picture 2 of 3' })).toHaveAttribute('aria-current', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Previous picture' }));
    expect(within(box).getByRole('button', { name: 'Go to picture 1 of 3' })).toHaveAttribute('aria-current', 'true');

    fireEvent.click(within(box).getByRole('button', { name: 'Go to picture 3 of 3' }));
    expect(within(box).getByRole('button', { name: 'Go to picture 3 of 3' })).toHaveAttribute('aria-current', 'true');
  });

  it('goes round the ends and follows a swipe', () => {
    media([img('a'), img('b')]);
    const box = screen.getByTestId('post-images');

    // Back from the first picture comes the last one.
    fireEvent.click(screen.getByRole('button', { name: 'Previous picture' }));
    expect(within(box).getByRole('button', { name: 'Go to picture 2 of 2' })).toHaveAttribute('aria-current', 'true');

    // A drag to the left moves forward, a drag to the right moves back.
    fireEvent.touchStart(box, { touches: [{ clientX: 200 }] });
    fireEvent.touchEnd(box, { changedTouches: [{ clientX: 60 }] });
    expect(within(box).getByRole('button', { name: 'Go to picture 1 of 2' })).toHaveAttribute('aria-current', 'true');

    fireEvent.touchStart(box, { touches: [{ clientX: 60 }] });
    fireEvent.touchEnd(box, { changedTouches: [{ clientX: 220 }] });
    expect(within(box).getByRole('button', { name: 'Go to picture 2 of 2' })).toHaveAttribute('aria-current', 'true');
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

  it('keeps every picture in the carousel, however many there are', () => {
    media(['a', 'b', 'c', 'd', 'e', 'f'].map((id) => img(id)));
    expect(within(screen.getByTestId('post-images')).getAllByRole('img')).toHaveLength(6);
    expect(screen.queryByText('+2')).toBeNull();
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

  it('shows a clean image whole and counts a clean PDF beside it as one file', () => {
    media([img('a'), doc('d1', 'Report.pdf', 'application/pdf')]);
    const pictures = within(screen.getByTestId('post-images')).getAllByRole('img');
    expect(pictures).toHaveLength(1);
    expect(pictures[0]).toHaveAttribute('src', attachmentImageUrl('p1', 'a', 480));
    expect(pictures[0]).toHaveClass('object-contain');
    expect(screen.getByText('1 file attached')).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /Report/ })).toBeNull();
  });

  it('falls back to today’s cover picture and file count when the feed sends no list', () => {
    const { container, unmount } = media(undefined, { coverId: 'c1', attachmentCount: 3 });
    expect(container.querySelector('img')).toHaveAttribute('src', attachmentImageUrl('p1', 'c1', 480));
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

  it('shows a download link for a clean PDF on internship_opening', () => {
    const post = {
      ...base,
      id: 'post-1',
      postType: 'internship_opening',
      attachments: [
        {
          id: 'att-1',
          fileName: 'EV_JD.pdf',
          contentType: 'application/pdf',
          sizeBytes: 204800,
          clean: true,
          access: 'open',
        },
      ],
    } as unknown as FeedPost;

    render(<PostMedia post={post} />);

    expect(screen.getByText('1 file attached')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /EV_JD\.pdf/i });
    expect(link.getAttribute('href')).toMatch(/\/api\/feed\/post-1\/attachments\/att-1\/file$/);
  });

  it('shows no download link when the attachment is unscanned (clean=false)', () => {
    const post = {
      ...base,
      id: 'post-1',
      postType: 'internship_opening',
      attachments: [
        {
          id: 'att-2',
          fileName: 'pending_jd.pdf',
          contentType: 'application/pdf',
          sizeBytes: 102400,
          clean: false,
          access: 'open',
        },
      ],
    } as unknown as FeedPost;

    render(<PostMedia post={post} />);

    expect(screen.getByText('pending_jd.pdf')).toBeInTheDocument();
    expect(screen.getByText('Loading…')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /pending_jd\.pdf/i })).not.toBeInTheDocument();
  });

  it('does not list document files inline on a workspace post type', () => {
    const post = {
      ...base,
      id: 'post-1',
      postType: 'ug_stem_project',
      attachments: [
        {
          id: 'att-3',
          fileName: 'report.pdf',
          contentType: 'application/pdf',
          sizeBytes: 512000,
          clean: true,
          access: 'open',
        },
      ],
    } as unknown as FeedPost;

    render(<PostMedia post={post} />);

    expect(screen.getByText('1 file attached')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /report\.pdf/i })).not.toBeInTheDocument();
  });

  it('tells a reader a file is still being checked without linking it', () => {
    media([doc('d1', 'Report.pdf', 'application/pdf', false)]);
    expect(screen.getByText('Loading…')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Loading/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /Report/ })).toBeNull();
  });

  it('lets the uploader open their own pending file', () => {
    media([doc('d1', 'Report.pdf', 'application/pdf', false)], { mine: true });
    const link = screen.getByRole('link', { name: /Uploading/i });
    expect(link).toHaveAttribute('href', attachmentUrl('p1', 'd1'));
  });

  it('shows a failed file only to its author', () => {
    const failed = { ...doc('d1', 'Report.pdf', 'application/pdf', false), scanStatus: 'failed' as const };
    const { unmount } = media([failed]);
    expect(screen.queryByText(/Upload failed/)).toBeNull();
    unmount();
    media([failed], { mine: true });
    expect(screen.getByText('Upload failed. Try again.')).toBeInTheDocument();
  });
});
