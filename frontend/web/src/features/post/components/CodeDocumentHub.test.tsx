import { fireEvent, render, screen } from '@testing-library/react';

import CodeDocumentHub, { ipBadgeOf, videoEmbed } from './CodeDocumentHub';

const links = {
  documentPdfUrl: 'https://files.example.test/soil-report.pdf',
  githubRepoUrl: 'https://github.com/example/soil-sensor',
  googleDriveUrl: 'https://drive.google.com/drive/folders/abc123',
  demoVideoUrl: 'https://youtu.be/dQw4w9WgXcQ',
};
const post = (details: Record<string, string>, mine?: boolean) => ({ id: 'p1', title: 'Soil sensors', mine, details });
const locked = { ...links, ipProtection: 'PATENTED', accessPolicy: 'NDA_REQUIRED' };

beforeEach(() => {
  // Each test starts with no saved repository anchors.
  window.localStorage.clear();
});

/** Opens the signature modal. */
async function openNdaModal() {
  fireEvent.click(screen.getByRole('button', { name: 'Sign NDA to Unlock' }));
  expect(await screen.findByRole('dialog')).toBeInTheDocument();
}

describe('CodeDocumentHub: open projects', () => {
  it('shows the watermarked PDF card, both repositories and an embedded demo, with no lock', () => {
    render(<CodeDocumentHub post={post({ ...links, ipProtection: 'NONE' })} />);
    expect(screen.queryByText(/is Protected/)).toBeNull();
    // The PDF arrives as "{title}.pdf" behind the preview card's badge.
    expect(screen.getByText('Soil sensors.pdf')).toBeInTheDocument();
    expect(screen.getByText('Watermarked PDF')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open PDF/ })).toHaveAttribute('href', links.documentPdfUrl);
    expect(screen.getByRole('link', { name: /GitHub Repo/ })).toHaveAttribute('href', links.githubRepoUrl);
    expect(screen.getByRole('link', { name: /Google Drive/ })).toHaveAttribute('href', links.googleDriveUrl);
    expect(screen.getByTitle('Demo video for Soil sensors')).toHaveAttribute(
      'src',
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
    );
  });

  it('says so when nothing is linked, and ignores values that are not http(s) links', () => {
    render(<CodeDocumentHub post={post({ githubRepoUrl: 'javascript:alert(1)' })} />);
    expect(screen.getByText(/No research document, repositories or demo video/)).toBeInTheDocument();
    expect(screen.queryAllByRole('link')).toHaveLength(0);
  });
});

describe('CodeDocumentHub: patent protection', () => {
  it('locks a patent-pending project for others, with a yellow badge and the NDA text', () => {
    render(<CodeDocumentHub post={post({ ...links, ipProtection: 'PATENT_PENDING', accessPolicy: 'NDA_REQUIRED' })} />);
    expect(screen.getByText('Code & Document Hub is Protected')).toBeInTheDocument();
    expect(
      screen.getByText(/reveal the GitHub link, Google Drive link, research PDFs, and hardware demo video/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/tokens/)).toBeNull();
    // The badge comes first; the explanation names the status again.
    expect(screen.getAllByText('Patent pending')[0].className).toMatch(/amber/);
    expect(screen.queryAllByRole('link')).toHaveLength(0);
    expect(screen.queryByTitle(/Demo video/)).toBeNull();
  });

  it('marks a Patented project with a red badge', () => {
    render(<CodeDocumentHub post={post(locked)} />);
    expect(screen.getAllByText('Patented')[0].className).toMatch(/rose/);
  });

  it('offers the free signature flow instead of a disabled button, and opens the modal', async () => {
    render(<CodeDocumentHub post={post(locked)} />);
    const button = screen.getByRole('button', { name: 'Sign NDA to Unlock' });
    expect(button).toBeEnabled();
    fireEvent.click(button);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Protected Intellectual Property');
    expect(dialog).toHaveTextContent('NDA clauses summary');
    expect(dialog).toHaveTextContent('The owner approves each signing.');
    expect(dialog).not.toHaveTextContent(/tokens/);
    expect(screen.getByLabelText('Input Electronic Signature to Unlock')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign NDA' })).toBeInTheDocument();
    // Behind the modal the lock still holds: no asset link is reachable.
    expect(screen.getByText('Code & Document Hub is Protected')).toBeInTheDocument();
    expect(screen.queryAllByRole('link')).toHaveLength(0);
  });

  it('requires a full legal name before it signs anything', async () => {
    const sign = jest.fn();
    render(<CodeDocumentHub post={post(locked)} onSignNda={sign} />);
    await openNdaModal();
    fireEvent.click(screen.getByRole('button', { name: 'Sign NDA' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('E-Signature verification requires your full name.');
    expect(sign).not.toHaveBeenCalled();
    expect(screen.getByText('Code & Document Hub is Protected')).toBeInTheDocument();
  });

  it('opens for the author without any NDA', () => {
    render(<CodeDocumentHub post={post(locked, true)} />);
    expect(screen.queryByText(/is Protected/)).toBeNull();
    expect(screen.getByText('Visible to you as the author.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /GitHub Repo/ })).toBeInTheDocument();
  });

  it('shows the server’s error and stays locked when signing fails', async () => {
    const fail = jest.fn().mockRejectedValueOnce(new Error('This NDA cannot be signed right now.'));
    render(<CodeDocumentHub post={post(locked)} onSignNda={fail} />);
    await openNdaModal();
    fireEvent.change(screen.getByLabelText('Input Electronic Signature to Unlock'), {
      target: { value: 'Ada Lovelace' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign NDA' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('This NDA cannot be signed right now.');
    expect(screen.getByText('Code & Document Hub is Protected')).toBeInTheDocument();
    expect(screen.queryAllByRole('link')).toHaveLength(0);
  });
});

describe('CodeDocumentHub: author repository anchors', () => {
  it('lets the author edit and save the repository URLs', async () => {
    render(<CodeDocumentHub post={post({ ...links, ipProtection: 'NONE' }, true)} />);
    expect(screen.getByText(/Adjust repository anchors/)).toBeInTheDocument();
    const github = screen.getByLabelText('GitHub Link');
    expect(github).toHaveValue(links.githubRepoUrl);

    fireEvent.change(github, { target: { value: 'https://github.com/example/soil-sensor-v2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Repo URLs' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Repo URLs saved.');
    expect(screen.getByRole('link', { name: /GitHub Repo/ })).toHaveAttribute(
      'href',
      'https://github.com/example/soil-sensor-v2',
    );
    const saved: Record<string, { github: string }> = JSON.parse(
      window.localStorage.getItem('iihub:post:repos') ?? '{}',
    );
    expect(saved.p1.github).toBe('https://github.com/example/soil-sensor-v2');
  });

  it('refuses a link that is not http(s)', () => {
    render(<CodeDocumentHub post={post({ ...links, ipProtection: 'NONE' }, true)} />);
    fireEvent.change(screen.getByLabelText('Google Drive Link'), { target: { value: 'javascript:alert(1)' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Repo URLs' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Links must start with https://.');
    expect(screen.queryByRole('status')).toBeNull();
  });
});

describe('CodeDocumentHub: the server-authority NDA gate (objective #5)', () => {
  /** A gated post whose server carries the viewer's state; the local record says nothing. */
  const serverPost = (ndaState?: 'none' | 'pending' | 'revoked' | 'approved' | 'owner', details: Record<string, string> = { ...links, ipProtection: 'PATENT_PENDING', accessPolicy: 'NDA_REQUIRED' }) => ({
    id: 'p1',
    title: 'Soil sensors',
    details,
    gated: true,
    ndaState,
  });

  it('locks on the server’s gated flag even without an access policy, labelled from its IP protection', () => {
    render(<CodeDocumentHub post={serverPost('none', { ipProtection: 'PATENTED' })} />);
    expect(screen.getByText('Code & Document Hub is Protected')).toBeInTheDocument();
    // The label comes from the post's IP protection; the lock from the server's gated flag.
    expect(screen.getByText(/tagged/)).toHaveTextContent('Patented');
    expect(screen.queryAllByRole('link')).toHaveLength(0);
  });

  it('asks for no tokens when the server keeps the record: free signing, "Sign NDA" button', async () => {
    render(<CodeDocumentHub post={serverPost('none')} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sign NDA to Unlock' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Sign NDA');
    expect(screen.getByRole('button', { name: 'Sign NDA' })).toBeInTheDocument();
    // Signing is free: no wallet, no token wording anywhere.
    expect(dialog).not.toHaveTextContent(/tokens/);
  });

  it('signing through the server ends in "Awaiting owner approval", not unlocked', async () => {
    const sign = jest.fn().mockResolvedValue(undefined);
    render(<CodeDocumentHub post={serverPost('none')} onSignNda={sign} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sign NDA to Unlock' }));
    await screen.findByRole('dialog');
    fireEvent.change(screen.getByLabelText('Input Electronic Signature to Unlock'), {
      target: { value: 'Ada Lovelace' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign NDA' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Awaiting owner approval');
    expect(sign).toHaveBeenCalledWith('Ada Lovelace');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryAllByRole('link')).toHaveLength(0);
  });

  it('a pending state waits without offering another signing', () => {
    render(<CodeDocumentHub post={serverPost('pending')} />);
    expect(screen.getByRole('status')).toHaveTextContent('Awaiting owner approval');
    expect(screen.queryByRole('button', { name: 'Sign NDA to Unlock' })).toBeNull();
  });

  it('a revoked state offers signing again with the withdrawal notice', () => {
    render(<CodeDocumentHub post={serverPost('revoked')} />);
    expect(screen.getByText(/withdrawn by the owner/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign NDA to Unlock' })).toBeInTheDocument();
  });

  it('opens straight for an approved state and for the author, with no lock at all', () => {
    const { unmount } = render(<CodeDocumentHub post={serverPost('approved')} />);
    expect(screen.queryByText(/is Protected/)).toBeNull();
    expect(screen.getByRole('link', { name: /GitHub Repo/ })).toBeInTheDocument();
    unmount();

    render(<CodeDocumentHub post={{ ...serverPost('none'), mine: true }} />);
    expect(screen.queryByText(/is Protected/)).toBeNull();
    expect(screen.getByRole('link', { name: /GitHub Repo/ })).toBeInTheDocument();
  });

  it('treats a post that carries no NDA state as unsigned: locked, free signing, then waiting', async () => {
    const sign = jest.fn().mockResolvedValue(undefined);
    render(<CodeDocumentHub post={post(locked)} onSignNda={sign} />);
    expect(screen.queryByText(/tokens/)).toBeNull();
    await openNdaModal();
    fireEvent.change(screen.getByLabelText('Input Electronic Signature to Unlock'), {
      target: { value: 'Ada Lovelace' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign NDA' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Awaiting owner approval');
    expect(sign).toHaveBeenCalledWith('Ada Lovelace');
    expect(screen.queryAllByRole('link')).toHaveLength(0);
  });
});

describe('helpers', () => {
  it('reads the IP badge defensively', () => {
    expect(ipBadgeOf({ ipProtection: 'PATENTED' })).toBe('PATENTED');
    expect(ipBadgeOf({ ipProtection: 'PATENT_PENDING' })).toBe('PATENT_PENDING');
    expect(ipBadgeOf({ ipProtection: 'TRADE_SECRET' })).toBe('TRADE_SECRET');
    expect(ipBadgeOf({ ipProtection: 'NONE' })).toBeNull();
    expect(ipBadgeOf(null)).toBeNull();
  });

  it('embeds only known video hosts and direct video files', () => {
    expect(videoEmbed('https://www.youtube.com/watch?v=dQw4w9WgXcQ')?.src).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
    expect(videoEmbed('https://youtube.com/shorts/abcDEF12345')?.src).toBe('https://www.youtube-nocookie.com/embed/abcDEF12345');
    expect(videoEmbed('https://vimeo.com/123456')?.src).toBe('https://player.vimeo.com/video/123456');
    expect(videoEmbed('https://drive.google.com/file/d/1AbCdEfGh/view')?.src).toBe('https://drive.google.com/file/d/1AbCdEfGh/preview');
    expect(videoEmbed('https://cdn.example.test/demo.mp4')).toEqual({ kind: 'video', src: 'https://cdn.example.test/demo.mp4' });
    expect(videoEmbed('https://example.test/watch')).toBeNull();
    expect(videoEmbed('javascript:alert(1)')).toBeNull();
  });
});
