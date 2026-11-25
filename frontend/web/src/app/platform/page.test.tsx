import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const push = jest.fn();
const router = { push };
jest.mock('next/navigation', () => ({ useRouter: () => router }));

jest.mock('@/features/platform/api/platform', () => ({
  ...jest.requireActual('@/features/platform/api/platform'),
  listPlatformOrganisations: jest.fn(),
  decidePlatformOrganisation: jest.fn(),
  platformLogout: jest.fn().mockResolvedValue(undefined),
  PlatformSessionExpiredError: class extends Error {},
  getErrorMessage: (error: unknown) =>
    error instanceof Error ? error.message : 'Something went wrong',
}));

import {
  decidePlatformOrganisation,
  listPlatformOrganisations,
} from '@/features/platform/api/platform';
import PlatformReviewPage from './page';

const list = listPlatformOrganisations as jest.Mock;
const decide = decidePlatformOrganisation as jest.Mock;

const pending = {
  kind: 'organization',
  id: '11111111-1111-1111-1111-111111111111',
  name: 'Acme Labs',
  domain: 'acme.example',
  status: 'pending_approval',
  verified: false,
  statusReason: null,
  createdAt: '2026-11-20T00:00:00.000Z',
};

beforeEach(() => {
  push.mockReset();
  list.mockReset().mockResolvedValue({ page: 1, pageSize: 25, items: [pending] });
  decide.mockReset().mockResolvedValue(undefined);
});

describe('platform review screen', () => {
  it('lists the queue with the decisions the status allows', async () => {
    render(<PlatformReviewPage />);
    expect(await screen.findByText('Acme Labs')).toBeInTheDocument();
    expect(screen.getByText('Status: Pending')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Approve' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reject' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Suspend' })).not.toBeInTheDocument();
  });

  it('approves directly and reloads the queue', async () => {
    render(<PlatformReviewPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    await waitFor(() =>
      expect(decide).toHaveBeenCalledWith(pending.kind, pending.id, 'approve', undefined),
    );
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
  });

  it('asks for a reason before rejecting', async () => {
    render(<PlatformReviewPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Reject' }));
    const box = await screen.findByLabelText('Why?');
    fireEvent.change(box, { target: { value: 'Not a real organisation' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save decision' }));
    await waitFor(() =>
      expect(decide).toHaveBeenCalledWith(pending.kind, pending.id, 'reject', 'Not a real organisation'),
    );
  });

  it('shows an empty queue plainly', async () => {
    list.mockResolvedValueOnce({ page: 1, pageSize: 25, items: [] });
    render(<PlatformReviewPage />);
    expect(await screen.findByText('Nothing to review.')).toBeInTheDocument();
  });
});
