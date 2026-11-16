import { act, fireEvent, render, screen } from '@testing-library/react';

import PostModal from './PostModal';

const fetchPostDetail = jest.fn();
jest.mock('@/lib/api/engagement', () => ({
  NO_STATS: { likes: 0, comments: 0, reshares: 0, liked: false, reshared: false },
  COMMENT_MAX: 1000,
  fetchPostDetail: (...a: unknown[]) => fetchPostDetail(...a),
  fetchComments: jest.fn().mockResolvedValue([]),
  fetchCommentPage: jest.fn().mockResolvedValue({ comments: [], nextCursor: null }),
  fetchReplies: jest.fn().mockResolvedValue({ comments: [], nextCursor: null }),
  addComment: jest.fn(),
  deleteComment: jest.fn(),
  setLike: jest.fn(),
  setReshare: jest.fn(),
}));

const post = {
  id: 'p1',
  postType: 'hackathon',
  accountType: 'individual',
  title: 'AgriTech Sprint',
  excerpt: 'Full text of the post.',
  body: 'Full text of the post.',
  tags: ['agri'],
  publishedAt: '2026-10-30T10:00:00.000Z',
  author: { displayName: 'Asha Rao', avatarUrl: null, logoUrl: null, verified: false },
  details: { organiser: 'IIT Madras' },
  stats: { likes: 2, comments: 0, reshares: 0, liked: false, reshared: false },
};

describe('PostModal: a post opened as a card over the feed', () => {
  beforeEach(() => {
    fetchPostDetail.mockReset();
    fetchPostDetail.mockResolvedValue({ status: 'ready', post });
  });

  it('shows the full post and its comments in a dialog', async () => {
    render(<PostModal postId="p1" onClose={() => undefined} />);
    expect(screen.getByRole('dialog', { name: 'Post' })).toBeInTheDocument();
    await act(async () => undefined);
    expect(screen.getByRole('heading', { level: 1, name: 'AgriTech Sprint' })).toBeInTheDocument();
    expect(screen.getByText('Full text of the post.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /^Public Reviews/ })).toBeInTheDocument();
    expect(fetchPostDetail).toHaveBeenCalledWith('p1');
  });

  it('is laid out like the design: header with domain and status, author, mentor, title, tiles, footer button', async () => {
    fetchPostDetail.mockResolvedValue({
      status: 'ready',
      post: {
        ...post,
        postType: 'ug_stem_project',
        title: 'Solar Rover',
        body: ['First paragraph.', 'Second paragraph.'].join(String.fromCharCode(10, 10)),
        details: { institution: 'IISc', mentor: 'Dr. K. Venkat', projectStatus: 'Field tested', domain: 'Robotics', repo: 'https://example.org/repo' },
      },
    });
    render(<PostModal postId="p1" onClose={() => undefined} />);
    await act(async () => undefined);

    // Header: domain, status, and the Esc hint.
    expect(screen.getByText('Academic and Research')).toBeInTheDocument();
    expect(screen.getAllByText('Field tested').length).toBeGreaterThan(0);
    expect(screen.getByText('ESC to close')).toBeInTheDocument();
    // Mentor line, title, two paragraphs.
    expect(screen.getByText('Dr. K. Venkat')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Solar Rover' })).toBeInTheDocument();
    expect(screen.getByText('First paragraph.')).toBeInTheDocument();
    expect(screen.getByText('Second paragraph.')).toBeInTheDocument();
    // Fields as tiles. The "View repository" CTA is gone — the Code &
    // Document Hub tab owns repository links now.
    expect(screen.getByText('Robotics')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /View repository/ })).toBeNull();
  });

  it('shows attached pictures as a banner and the other files as a download list', async () => {
    fetchPostDetail.mockResolvedValue({
      status: 'ready',
      post: {
        ...post,
        attachments: [
          { id: 'a1', fileName: 'prototype.png', contentType: 'image/png', sizeBytes: 250000, clean: true },
          { id: 'a2', fileName: 'schematics.pdf', contentType: 'application/pdf', sizeBytes: 2048, clean: true },
          { id: 'a3', fileName: 'waiting.zip', contentType: 'application/zip', sizeBytes: 900, clean: false },
        ],
      },
    });
    render(<PostModal postId="p1" onClose={() => undefined} />);
    await act(async () => undefined);

    expect(screen.getByRole('img', { name: /prototype\.png/ })).toHaveAttribute(
      'src',
      expect.stringMatching(/\/api\/feed\/p1\/attachments\/a1\/file$/),
    );
    const list = screen.getByRole('region', { name: 'Code & Document Hub' });
    expect(list).toHaveTextContent('schematics.pdf');
    expect(list).toHaveTextContent('2 KB');
    expect(screen.getByRole('link', { name: /schematics\.pdf/ })).toHaveAttribute('href', expect.stringMatching(/\/attachments\/a2\/file$/));
    // A file still waiting for its scan is listed but cannot be opened.
    expect(list).toHaveTextContent('Checking for viruses');
    expect(screen.getByText('waiting.zip').closest('a')).toBeNull();
  });

  it('closes with the button, with Escape and with a click outside; not with a click inside', async () => {
    const onClose = jest.fn();
    render(<PostModal postId="p1" onClose={onClose} />);
    await act(async () => undefined);

    fireEvent.mouseDown(screen.getByRole('dialog'));
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Close post' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.mouseDown(screen.getByTestId('post-modal'));
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('says so when the post is gone', async () => {
    fetchPostDetail.mockResolvedValue({ status: 'missing' });
    render(<PostModal postId="p1" onClose={() => undefined} />);
    await act(async () => undefined);
    expect(screen.getByRole('alert')).toHaveTextContent('not available');
  });

  it('locks the page behind it and unlocks on close', async () => {
    const { unmount } = render(<PostModal postId="p1" onClose={() => undefined} />);
    expect(document.body.style.overflow).toBe('hidden');
    unmount();
    expect(document.body.style.overflow).not.toBe('hidden');
  });
});
