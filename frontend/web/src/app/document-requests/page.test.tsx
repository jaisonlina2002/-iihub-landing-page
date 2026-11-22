import { act, fireEvent, render, screen, within } from '@testing-library/react';

import DocumentRequestsPage from './page';

jest.mock('@/shared/layout/AppShell', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const fetchAccessInbox = jest.fn();
const decideAccessRequest = jest.fn();
jest.mock('@/features/post/api/document-access', () => ({
  fetchAccessInbox: (...a: unknown[]) => fetchAccessInbox(...a),
  decideAccessRequest: (...a: unknown[]) => decideAccessRequest(...a),
}));

// The NDA signings section shares this page; its own inbox is mocked so it
// never reaches the network and never competes for roles in these queries.
const fetchNdaInbox = jest.fn();
const decideNda = jest.fn();
jest.mock('@/features/post/api/nda', () => ({
  fetchNdaInbox: (...a: unknown[]) => fetchNdaInbox(...a),
  decideNda: (...a: unknown[]) => decideNda(...a),
}));

const item = (id: string, status = 'pending', name = 'Rohan Sharma') => ({
  id,
  status,
  createdAt: '2026-11-12T10:00:00.000Z',
  decidedAt: null,
  canRequestAgainAt: null,
  post: { id: 'p1', title: 'Phased-array radar' },
  attachment: { id: 'a1', fileName: 'design.pdf' },
  requester: { id: 'u2', displayName: name, username: 'rohan.s', avatarUrl: null },
});

/** One signed NDA row for the section under "NDA signings". */
const ndaItem = (id: string, status = 'pending', name = 'Meera Iyer') => ({
  id,
  status,
  createdAt: '2026-11-12T10:00:00.000Z',
  decidedAt: null,
  signature: name,
  post: { id: 'p9', title: 'Soil sensors' },
  signer: { id: 'u3', displayName: name, username: 'meera.i', avatarUrl: null },
});

/** The file requests half of the page; the NDA section is queried separately. */
const filesRegion = () => screen.getByRole('region', { name: 'File requests' });

async function renderPage() {
  render(<DocumentRequestsPage />);
  await act(async () => undefined);
}

describe('File requests page: the owner decides who gets a file', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    fetchNdaInbox.mockResolvedValue({ requests: [], nextCursor: null });
    decideNda.mockResolvedValue('approved');
  });

  it('lists waiting requests with who asked, for which file, on which post', async () => {
    fetchAccessInbox.mockResolvedValue({ requests: [item('r1')], nextCursor: null });
    await renderPage();

    expect(fetchAccessInbox).toHaveBeenCalledWith('pending');
    const row = screen.getByTestId('request-r1');
    expect(row).toHaveTextContent('Rohan Sharma');
    expect(row).toHaveTextContent('@rohan.s');
    expect(row).toHaveTextContent('design.pdf');
    expect(within(row).getByRole('link', { name: 'Phased-array radar' })).toHaveAttribute('href', '/post/p1');
    expect(screen.getByText(/carries their @username as a watermark/)).toBeInTheDocument();
  });

  it('approving removes the row from Waiting and confirms in words', async () => {
    fetchAccessInbox.mockResolvedValue({ requests: [item('r1')], nextCursor: null });
    decideAccessRequest.mockResolvedValue({ ...item('r1', 'approved') });
    await renderPage();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Approve Rohan Sharma/ }));
    });
    expect(decideAccessRequest).toHaveBeenCalledWith('r1', 'approve');
    expect(screen.queryByTestId('request-r1')).not.toBeInTheDocument();
    expect(within(filesRegion()).getByRole('status')).toHaveTextContent(
      'Rohan Sharma can now download design.pdf.',
    );
  });

  it('the Approved tab offers to withdraw access', async () => {
    fetchAccessInbox.mockResolvedValueOnce({ requests: [], nextCursor: null });
    fetchAccessInbox.mockResolvedValueOnce({ requests: [item('r2', 'approved')], nextCursor: null });
    decideAccessRequest.mockResolvedValue(item('r2', 'revoked'));
    await renderPage();
    expect(screen.getByText('No one is waiting for a file.')).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(within(filesRegion()).getByRole('tab', { name: 'Approved' }));
    });
    expect(fetchAccessInbox).toHaveBeenLastCalledWith('approved');
    await act(async () => {
      fireEvent.click(within(filesRegion()).getByRole('button', { name: /Withdraw access/ }));
    });
    expect(decideAccessRequest).toHaveBeenCalledWith('r2', 'revoke');
  });

  it('pages with the cursor and never shows a row twice', async () => {
    fetchAccessInbox
      .mockResolvedValueOnce({ requests: [item('r1')], nextCursor: 'c1' })
      .mockResolvedValueOnce({ requests: [item('r1'), item('r3', 'pending', 'Meera Iyer')], nextCursor: null });
    await renderPage();

    await act(async () => {
      fireEvent.click(within(filesRegion()).getByRole('button', { name: 'Show more' }));
    });
    expect(fetchAccessInbox).toHaveBeenLastCalledWith('pending', 'c1');
    expect(screen.getAllByTestId(/^request-/)).toHaveLength(2);
    expect(within(filesRegion()).queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument();
  });

  it('says so when a decision fails and keeps the row', async () => {
    fetchAccessInbox.mockResolvedValue({ requests: [item('r1')], nextCursor: null });
    decideAccessRequest.mockRejectedValue(new Error('This request has already been decided.'));
    await renderPage();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Decline/ }));
    });
    expect(within(filesRegion()).getByRole('alert')).toHaveTextContent('already been decided');
    expect(screen.getByTestId('request-r1')).toBeInTheDocument();
  });
});

describe('NDA signings section: the owner approves each signing', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    fetchAccessInbox.mockResolvedValue({ requests: [], nextCursor: null });
    decideAccessRequest.mockResolvedValue({});
    fetchNdaInbox.mockResolvedValue({ requests: [], nextCursor: null });
    decideNda.mockResolvedValue('approved');
  });

  const ndaRegion = () => screen.getByRole('region', { name: 'NDA signings' });

  it('lists a waiting signing with the signer, the signature and the post', async () => {
    fetchNdaInbox.mockResolvedValue({ requests: [ndaItem('n1')], nextCursor: null });
    await renderPage();

    expect(fetchNdaInbox).toHaveBeenCalledWith('pending');
    const row = within(ndaRegion()).getByTestId('nda-n1');
    expect(row).toHaveTextContent('Meera Iyer');
    expect(row).toHaveTextContent('@meera.i');
    expect(row).toHaveTextContent('Soil sensors');
    expect(row).toHaveTextContent('as “Meera Iyer”');
    expect(within(row).getByRole('link', { name: 'Soil sensors' })).toHaveAttribute('href', '/post/p9');
  });

  it('approving removes the row from Waiting and confirms in words', async () => {
    fetchNdaInbox.mockResolvedValue({ requests: [ndaItem('n1')], nextCursor: null });
    decideNda.mockResolvedValue('approved');
    await renderPage();

    await act(async () => {
      fireEvent.click(within(ndaRegion()).getByRole('button', { name: /^Approve Meera Iyer/ }));
    });
    expect(decideNda).toHaveBeenCalledWith('n1', 'approve');
    expect(screen.queryByTestId('nda-n1')).not.toBeInTheDocument();
    expect(within(ndaRegion()).getByRole('status')).toHaveTextContent(
      'Meera Iyer can now read Soil sensors in full.',
    );
  });

  it('the Withdrawn tab offers to approve again', async () => {
    fetchNdaInbox.mockResolvedValueOnce({ requests: [], nextCursor: null });
    fetchNdaInbox.mockResolvedValueOnce({ requests: [ndaItem('n2', 'revoked')], nextCursor: null });
    await renderPage();
    expect(within(ndaRegion()).getByText('No one has signed an NDA on your protected posts.')).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(within(ndaRegion()).getByRole('tab', { name: 'Withdrawn' }));
    });
    expect(fetchNdaInbox).toHaveBeenLastCalledWith('revoked');
    await act(async () => {
      fireEvent.click(within(ndaRegion()).getByRole('button', { name: /Approve again/ }));
    });
    expect(decideNda).toHaveBeenCalledWith('n2', 'approve');
  });

  it('says so when the approval fails and keeps the row', async () => {
    fetchNdaInbox.mockResolvedValue({ requests: [ndaItem('n1')], nextCursor: null });
    decideNda.mockRejectedValue(new Error('This signing has already been decided.'));
    await renderPage();

    await act(async () => {
      fireEvent.click(within(ndaRegion()).getByRole('button', { name: /^Approve/ }));
    });
    expect(within(ndaRegion()).getByRole('alert')).toHaveTextContent('already been decided');
    expect(screen.getByTestId('nda-n1')).toBeInTheDocument();
  });

  it('pages with the cursor and never shows a signing twice', async () => {
    fetchNdaInbox
      .mockResolvedValueOnce({ requests: [ndaItem('n1')], nextCursor: 'c1' })
      .mockResolvedValueOnce({ requests: [ndaItem('n1'), ndaItem('n2', 'pending', 'Rohan Sharma')], nextCursor: null });
    await renderPage();

    await act(async () => {
      fireEvent.click(within(ndaRegion()).getByRole('button', { name: 'Show more' }));
    });
    expect(fetchNdaInbox).toHaveBeenLastCalledWith('pending', 'c1');
    expect(screen.getAllByTestId(/^nda-/)).toHaveLength(2);
    expect(within(ndaRegion()).queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument();
  });
});
