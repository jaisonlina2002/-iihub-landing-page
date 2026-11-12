import { fireEvent, render, screen } from '@testing-library/react';

import CodeDocumentHub, { patentStatusOf, videoEmbed } from './CodeDocumentHub';

const links = {
  documentPdfUrl: 'https://files.example.test/soil-report.pdf',
  githubRepoUrl: 'https://github.com/example/soil-sensor',
  googleDriveUrl: 'https://drive.google.com/drive/folders/abc123',
  demoVideoUrl: 'https://youtu.be/dQw4w9WgXcQ',
};
const post = (details: Record<string, string>, mine?: boolean) => ({ id: 'p1', title: 'Soil sensors', mine, details });

const ORIGINAL_BALANCE = process.env.NEXT_PUBLIC_MOCK_CREDIT_BALANCE;

beforeEach(() => {
  // Each test starts with a clean local NDA ledger and repository saves.
  window.localStorage.clear();
  process.env.NEXT_PUBLIC_MOCK_CREDIT_BALANCE = '5';
});

afterEach(() => {
  if (ORIGINAL_BALANCE === undefined) delete process.env.NEXT_PUBLIC_MOCK_CREDIT_BALANCE;
  else process.env.NEXT_PUBLIC_MOCK_CREDIT_BALANCE = ORIGINAL_BALANCE;
});

/** Opens the signature modal and waits until the wallet ledger has been read. */
async function openNdaModal(balance = process.env.NEXT_PUBLIC_MOCK_CREDIT_BALANCE ?? '5') {
  fireEvent.click(screen.getByRole('button', { name: 'Sign NDA to Unlock' }));
  expect(await screen.findByRole('dialog')).toBeInTheDocument();
  expect(await screen.findByText(`Wallet Token Ledger: ${balance}`)).toBeInTheDocument();
}

describe('CodeDocumentHub: open projects', () => {
  it('shows the watermarked PDF card, both repositories and an embedded demo, with no lock', () => {
    render(<CodeDocumentHub post={post({ ...links, patentStatus: 'NONE' })} />);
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
  it('locks a Ready for Patent project for others, with a yellow badge and the NDA text', () => {
    render(<CodeDocumentHub post={post({ ...links, patentStatus: 'READY_FOR_PATENT' })} />);
    expect(screen.getByText('Code & Document Hub is Protected')).toBeInTheDocument();
    expect(screen.getByText(/Sign a digital NDA \(costs 2 tokens\)/)).toBeInTheDocument();
    expect(
      screen.getByText(/reveal the GitHub link, Google Drive link, research PDFs, and hardware demo video/),
    ).toBeInTheDocument();
    // The badge comes first; the explanation names the status again.
    expect(screen.getAllByText('Ready for Patent')[0].className).toMatch(/amber/);
    expect(screen.queryAllByRole('link')).toHaveLength(0);
    expect(screen.queryByTitle(/Demo video/)).toBeNull();
  });

  it('marks a Patented project with a red badge', () => {
    render(<CodeDocumentHub post={post({ ...links, patentStatus: 'PATENTED' })} />);
    expect(screen.getAllByText('Patented')[0].className).toMatch(/rose/);
  });

  it('offers the signature flow instead of a disabled button, and opens the modal', async () => {
    render(<CodeDocumentHub post={post({ ...links, patentStatus: 'PATENTED' })} />);
    const button = screen.getByRole('button', { name: 'Sign NDA to Unlock' });
    expect(button).toBeEnabled();
    fireEvent.click(button);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Protected Intellectual Property');
    expect(dialog).toHaveTextContent('NDA clauses summary');
    expect(dialog).toHaveTextContent('costs 2 tokens');
    expect(screen.getByLabelText('Input Electronic Signature to Unlock')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign & Deduct 2 Tokens' })).toBeInTheDocument();
    // Behind the modal the lock still holds: no asset link is reachable.
    expect(screen.getByText('Code & Document Hub is Protected')).toBeInTheDocument();
    expect(screen.queryAllByRole('link')).toHaveLength(0);
  });

  it('requires a full legal name before it signs anything', async () => {
    render(<CodeDocumentHub post={post({ ...links, patentStatus: 'PATENTED' })} />);
    await openNdaModal();
    fireEvent.click(screen.getByRole('button', { name: 'Sign & Deduct 2 Tokens' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'E-Signature verification requires your full name.',
    );
    expect(screen.getByText('Code & Document Hub is Protected')).toBeInTheDocument();
  });

  it('warns when the wallet holds fewer than 2 tokens', async () => {
    process.env.NEXT_PUBLIC_MOCK_CREDIT_BALANCE = '1';
    render(<CodeDocumentHub post={post({ ...links, patentStatus: 'READY_FOR_PATENT' })} />);
    await openNdaModal('1');
    fireEvent.change(screen.getByLabelText('Input Electronic Signature to Unlock'), {
      target: { value: 'Ada Lovelace' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign & Deduct 2 Tokens' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You need 2 tokens to sign this NDA. Add tokens in your wallet, then try again.',
    );
    expect(screen.getByText(/Sign a digital NDA \(costs 2 tokens\)/)).toBeInTheDocument();
  });

  it('unlocks after a signature the local ledger records, deducting the 2 tokens', async () => {
    render(<CodeDocumentHub post={post({ ...links, patentStatus: 'PATENTED' })} />);
    await openNdaModal();
    fireEvent.change(screen.getByLabelText('Input Electronic Signature to Unlock'), {
      target: { value: 'Ada Lovelace' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign & Deduct 2 Tokens' }));

    expect(await screen.findByText('Unlocked with your NDA.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('2 tokens deducted from your wallet ledger.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /GitHub Repo/ })).toHaveAttribute('href', links.githubRepoUrl);
    // The signing survives a reload of this browser.
    const saved: Record<string, { signature: string; tokensSpent: number }> = JSON.parse(
      window.localStorage.getItem('iihub:nda:signed') ?? '{}',
    );
    expect(saved.p1).toMatchObject({ signature: 'Ada Lovelace', tokensSpent: 2 });
  });

  it('stays unlocked across a reload of this browser (the signing is on record)', async () => {
    const first = render(<CodeDocumentHub post={post({ ...links, patentStatus: 'PATENTED' })} />);
    await openNdaModal();
    fireEvent.change(screen.getByLabelText('Input Electronic Signature to Unlock'), {
      target: { value: 'Ada Lovelace' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign & Deduct 2 Tokens' }));
    await screen.findByText('Unlocked with your NDA.');
    first.unmount();

    render(<CodeDocumentHub post={post({ ...links, patentStatus: 'PATENTED' })} />);
    expect(screen.queryByText(/is Protected/)).toBeNull();
    expect(screen.getByText('Unlocked with your NDA.')).toBeInTheDocument();
    expect(screen.getByText('2 tokens deducted from your wallet ledger.')).toBeInTheDocument();
  });

  it('opens for the author without any NDA', () => {
    render(<CodeDocumentHub post={post({ ...links, patentStatus: 'PATENTED' }, true)} />);
    expect(screen.queryByText(/is Protected/)).toBeNull();
    expect(screen.getByText('Visible to you as the author.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /GitHub Repo/ })).toBeInTheDocument();
  });

  it('opens for a viewer the server says has signed', () => {
    render(<CodeDocumentHub post={post({ ...links, patentStatus: 'PATENTED' })} ndaSigned />);
    expect(screen.getByText('Unlocked with your NDA.')).toBeInTheDocument();
  });

  it('unlocks after a successful server signature, and shows the server’s error otherwise', async () => {
    const fail = jest.fn().mockRejectedValueOnce(new Error('Not enough tokens: signing needs 2.'));
    const { unmount } = render(<CodeDocumentHub post={post({ ...links, patentStatus: 'PATENTED' })} onSignNda={fail} />);
    await openNdaModal();
    fireEvent.change(screen.getByLabelText('Input Electronic Signature to Unlock'), {
      target: { value: 'Ada Lovelace' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign & Deduct 2 Tokens' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Not enough tokens: signing needs 2.');
    expect(screen.getByText('Code & Document Hub is Protected')).toBeInTheDocument();
    unmount();

    const ok = jest.fn().mockResolvedValue(undefined);
    render(<CodeDocumentHub post={post({ ...links, patentStatus: 'READY_FOR_PATENT' })} onSignNda={ok} />);
    await openNdaModal();
    fireEvent.change(screen.getByLabelText('Input Electronic Signature to Unlock'), {
      target: { value: 'Ada Lovelace' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign & Deduct 2 Tokens' }));
    expect(await screen.findByText('Unlocked with your NDA.')).toBeInTheDocument();
    expect(ok).toHaveBeenCalledWith('Ada Lovelace');
    // The server keeps its own ledger, so this browser adds no deduction line.
    expect(screen.queryByText(/tokens deducted/)).toBeNull();
  });
});

describe('CodeDocumentHub: author repository anchors', () => {
  it('lets the author edit and save the repository URLs', async () => {
    render(<CodeDocumentHub post={post({ ...links, patentStatus: 'NONE' }, true)} />);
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
    render(<CodeDocumentHub post={post({ ...links, patentStatus: 'NONE' }, true)} />);
    fireEvent.change(screen.getByLabelText('Google Drive Link'), { target: { value: 'javascript:alert(1)' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Repo URLs' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Links must start with https://.');
    expect(screen.queryByRole('status')).toBeNull();
  });
});

describe('helpers', () => {
  it('reads the patent status defensively', () => {
    expect(patentStatusOf({ patentStatus: 'patented' })).toBe('PATENTED');
    expect(patentStatusOf({ patentStatus: 'READY_FOR_PATENT' })).toBe('READY_FOR_PATENT');
    expect(patentStatusOf({ patentStatus: 'maybe' })).toBe('NONE');
    expect(patentStatusOf(null)).toBe('NONE');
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
