import { act, fireEvent, render, screen, within } from '@testing-library/react';

import type { PostDetail } from '@/features/feed/api/engagement';

// The comments thread fetches on mount; nothing here is about comments.
jest.mock('@/features/feed/api/engagement', () => ({
  ...jest.requireActual('@/features/feed/api/engagement'),
  fetchComments: jest.fn().mockResolvedValue([]),
  fetchCommentPage: jest.fn().mockResolvedValue({ comments: [], nextCursor: null }),
}));
const signNda = jest.fn();
jest.mock('@/features/post/api/nda', () => ({
  ...jest.requireActual('@/features/post/api/nda'),
  signNda: (...a: unknown[]) => signNda(...a),
}));

import PostDetailPanel from './PostDetailPanel';

/** A protected post as the server sends it: card facts in, body and files withheld. */
const post = (over: Partial<PostDetail> = {}) =>
  ({
    id: 'p1',
    postType: 'ug_stem_project',
    accountType: 'individual',
    title: 'Soil sensors',
    excerpt: null,
    body: null,
    tags: [],
    publishedAt: '2026-11-10T10:00:00.000Z',
    author: { displayName: 'Asha Rao', avatarUrl: null, username: 'asha.rao' },
    details: { ipProtection: 'PATENT_PENDING', institution: 'IIT Bombay' },
    stats: { likes: 0, comments: 0, reshares: 0, liked: false, reshared: false },
    attachments: [],
    gated: true,
    ndaState: 'none' as const,
    ...over,
  }) as unknown as PostDetail;

async function panel(over: Partial<PostDetail> = {}) {
  render(<PostDetailPanel post={post(over)} />);
  await act(async () => undefined);
}

describe('PostDetailPanel: the NDA gate (objective #5)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    signNda.mockResolvedValue('pending');
  });

  it('keeps title, author and public facts, and says the body is behind an NDA', async () => {
    await panel();
    expect(screen.getByRole('heading', { name: 'Soil sensors' })).toBeInTheDocument();
    expect(screen.getByText('Asha Rao')).toBeInTheDocument();
    // The public card fact stays; the protected text and files do not.
    expect(screen.getByText('IIT Bombay')).toBeInTheDocument();
    expect(screen.getByText('This post is behind an NDA')).toBeInTheDocument();
    expect(screen.queryByText('The sensitive technical description.')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Code & Document Hub' })).toBeNull();
  });

  it('signing through the server ends in "Awaiting owner approval"', async () => {
    await panel();
    fireEvent.click(screen.getByRole('button', { name: 'Sign NDA to Unlock' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Input Electronic Signature to Unlock'), {
      target: { value: 'Ada Lovelace' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign NDA' }));

    expect(await within(screen.getByRole('region', { name: 'Protected content' })).findByRole('status')).toHaveTextContent(
      'Awaiting owner approval',
    );
    expect(signNda).toHaveBeenCalledWith('p1', 'Ada Lovelace');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('a pending signing waits without offering another one', async () => {
    await panel({ ndaState: 'pending' });
    expect(within(screen.getByRole('region', { name: 'Protected content' })).getByRole('status')).toHaveTextContent(
      'Awaiting owner approval',
    );
    expect(screen.queryByRole('button', { name: 'Sign NDA to Unlock' })).toBeNull();
  });

  it('a revoked signing offers to sign again', async () => {
    await panel({ ndaState: 'revoked' });
    expect(screen.getByText(/withdrawn by the owner/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign NDA to Unlock' })).toBeInTheDocument();
  });

  it('serves the full post once the server says approved', async () => {
    await panel({
      ndaState: 'approved',
      body: 'The sensitive technical description.',
      attachments: [
        { id: 'a1', fileName: 'plan.pdf', contentType: 'application/pdf', sizeBytes: 10, clean: true, access: 'open' as const },
      ],
    });
    expect(screen.queryByText('This post is behind an NDA')).toBeNull();
    expect(screen.getByText('The sensitive technical description.')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Code & Document Hub' })).toBeInTheDocument();
  });

  it('opens for the author even while gated', async () => {
    await panel({ mine: true, body: 'The sensitive technical description.' });
    expect(screen.queryByText('This post is behind an NDA')).toBeNull();
    expect(screen.getByText('The sensitive technical description.')).toBeInTheDocument();
  });

  it('an ungated post is served as before, with no lock anywhere', async () => {
    await panel({ gated: false, ndaState: undefined, body: 'An open project.' });
    expect(screen.queryByText('This post is behind an NDA')).toBeNull();
    expect(screen.getByText('An open project.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sign NDA to Unlock' })).toBeNull();
  });

  it('an older server (no gate fields) shows the post with no lock', async () => {
    await panel({ gated: undefined, ndaState: undefined, body: 'An ordinary post.' });
    expect(screen.queryByText('This post is behind an NDA')).toBeNull();
    expect(screen.getByText('An ordinary post.')).toBeInTheDocument();
  });

  it('shows the patent record below the description when the post is Patented', async () => {
    await panel({
      gated: false,
      ndaState: undefined,
      body: 'The research description.',
      details: {
        ipProtection: 'PATENTED',
        patentApplicationNumber: '1432/MUMNP/2010',
        patentGrantDate: '2016-04-01',
        patentTitle: 'A method for epidermal desensitization',
        patentNumber: '272455',
        patentApplicationStatus: 'Granted',
      },
    } as Partial<PostDetail>);
    const record = screen.getByRole('region', { name: 'Patent record' });
    expect(record).toBeInTheDocument();
    expect(record).toHaveTextContent('1432/MUMNP/2010');
    expect(record).toHaveTextContent('272455');
    expect(record).toHaveTextContent('Granted');
    expect(record).toHaveTextContent(/Patent information is provided by the listed owner and remains their responsibility/);
    // It is a section after the description, not part of the NDA lock.
    const description = screen.getByText('The research description.');
    expect(description.compareDocumentPosition(record) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows no patent record when the post is not patented', async () => {
    await panel({ gated: false, ndaState: undefined, body: 'Open research.', details: { ipProtection: 'COPYRIGHT', patentNumber: '123' } } as Partial<PostDetail>);
    expect(screen.queryByRole('region', { name: 'Patent record' })).toBeNull();
  });
});
