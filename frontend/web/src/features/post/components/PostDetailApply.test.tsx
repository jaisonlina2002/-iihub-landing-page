import { act, fireEvent, render, screen } from '@testing-library/react';

import type { PostDetail } from '@/features/feed/api/engagement';

import PostDetailPanel from './PostDetailPanel';

const applyToPost = jest.fn();
jest.mock('@/features/feed/api/engagement', () => ({
  ...jest.requireActual('@/features/feed/api/engagement'),
  applyToPost: (...a: unknown[]) => applyToPost(...a),
  fetchComments: jest.fn().mockResolvedValue([]),
  fetchCommentPage: jest.fn().mockResolvedValue({ comments: [], nextCursor: null }),
}));
// The full (resume) application is the other flow; here it answers "not applicable".
const applicationState = jest.fn();
jest.mock('@/features/post/api/applications', () => ({
  ...jest.requireActual('@/features/post/api/applications'),
  applicationState: (...a: unknown[]) => applicationState(...a),
}));

const post = (over: Partial<PostDetail> = {}) =>
  ({
    id: 'p1',
    postType: 'job_opening',
    accountType: 'individual',
    title: 'Junior Robotics Engineer',
    excerpt: 'Build arms.',
    body: 'Build arms.',
    tags: [],
    publishedAt: '2026-11-10T10:00:00.000Z',
    author: { displayName: 'Acme', avatarUrl: null, username: null },
    details: { company: 'Acme' },
    stats: { likes: 0, comments: 0, reshares: 0, liked: false, reshared: false },
    attachments: [],
    ...over,
  }) as unknown as PostDetail;

async function panel(over: Partial<PostDetail> = {}) {
  render(<PostDetailPanel post={post(over)} />);
  await act(async () => undefined);
}

describe("PostDetailPanel: Apply on the post's own page", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    applyToPost.mockResolvedValue({ applied: true, alreadyApplied: false });
  });

  it.each(['job_opening', 'internship_opening'])('offers Apply on a %s and sends it once', async (postType) => {
    await panel({ postType });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    });
    expect(applyToPost).toHaveBeenCalledWith('p1');
    expect(screen.getByText('Application request sent')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Applied' })).toBeDisabled();
  });

  it('starts as Applied when the server already holds the application', async () => {
    await panel({ applied: true });
    expect(screen.getByRole('button', { name: 'Applied' })).toBeDisabled();
  });

  it('offers no Apply on your own opening', async () => {
    await panel({ mine: true });
    expect(screen.queryByRole('button', { name: 'Apply' })).toBeNull();
  });

  it('uses only the external application link when the author supplied one', async () => {
    await panel({
      postType: 'job_opening',
      details: { company: 'Acme', applyLink: 'https://careers.example/apply' },
    });
    expect(screen.getByRole('link', { name: /Apply now/ })).toHaveAttribute('href', 'https://careers.example/apply');
    expect(screen.queryByRole('button', { name: 'Apply' })).toBeNull();
    expect(applyToPost).not.toHaveBeenCalled();
  });

  it('hides the full application when an organisation supplied an application link', async () => {
    applicationState.mockResolvedValue({ applicable: true, applied: false, status: null, closed: false });
    await panel({
      accountType: 'organization',
      postType: 'internship_opening',
      details: { company: 'Acme', applyLink: 'https://careers.example/apply' },
    });
    expect(screen.getByRole('link', { name: /Apply now/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Apply now' })).toBeNull();
  });

  it("leaves an organisation's opening to the full resume application", async () => {
    applicationState.mockResolvedValue({ applicable: true, applied: false, status: null, closed: false });
    await panel({ accountType: 'organization' });
    // The one-click button is not there; the resume flow's "Apply now" is.
    expect(screen.queryByRole('button', { name: 'Apply' })).toBeNull();
    expect(await screen.findByRole('button', { name: 'Apply now' })).toBeInTheDocument();
    expect(applyToPost).not.toHaveBeenCalled();
  });

  it('offers no Apply on a post that is not an opening', async () => {
    await panel({ postType: 'ug_stem_project', details: {} });
    expect(screen.queryByRole('button', { name: 'Apply' })).toBeNull();
  });
});
