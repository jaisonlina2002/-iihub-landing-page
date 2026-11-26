import { fireEvent, render, screen } from '@testing-library/react';

import MyInstitutionsPage from './page';
import {
  acceptInvite,
  declineInvite,
  fetchMyAssociations,
  withdrawAssociation,
} from '@/features/organization/api/associations';
import { ApiError } from '@/shared/api-client/client';

jest.mock('next/navigation', () => ({
  usePathname: () => '/institutions',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));
jest.mock('@/shared/layout/AppShell', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
jest.mock('@/features/organization/api/associations', () => ({
  ...jest.requireActual('@/features/organization/api/associations'),
  fetchMyAssociations: jest.fn(),
  acceptInvite: jest.fn(),
  declineInvite: jest.fn(),
  withdrawAssociation: jest.fn(),
}));

const mine = fetchMyAssociations as jest.Mock;
const accept = acceptInvite as jest.Mock;
const decline = declineInvite as jest.Mock;
const withdraw = withdrawAssociation as jest.Mock;

const row = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
  id,
  relationshipType: 'current_student',
  status: 'active',
  initiatedBy: 'student',
  endedBy: null,
  createdAt: '2026-11-10T10:00:00.000Z',
  updatedAt: '2026-11-12T10:00:00.000Z',
  institution: { id: `i-${id}`, slug: id, name, logoUrl: null, city: 'Chennai' },
  ...extra,
});

beforeEach(() => {
  for (const mock of [mine, accept, decline, withdraw]) mock.mockReset();
});

describe('My institutions', () => {
  it('lists each institution with where it stands, linking to its page', async () => {
    mine.mockResolvedValue({
      associations: [
        row('kaveri', 'Kaveri College'),
        row('anna', 'Anna Institute', { status: 'pending', initiatedBy: 'institution', relationshipType: 'alumni' }),
        row('psg', 'PSG Tech', { status: 'pending' }),
        row('old', 'Old School', { status: 'withdrawn', endedBy: 'institution' }),
        row('nope', 'Nope Uni', { status: 'rejected', endedBy: 'institution' }),
      ],
      nextCursor: null,
    });
    render(<MyInstitutionsPage />);

    expect(await screen.findByRole('link', { name: 'Kaveri College' })).toHaveAttribute('href', '/institution/kaveri');
    expect(screen.getByText('Confirmed')).toBeInTheDocument();
    expect(screen.getByText('Invite to answer')).toBeInTheDocument();
    expect(screen.getByText('Request sent')).toBeInTheDocument();
    expect(screen.getByText('Removed by institution')).toBeInTheDocument();
    expect(screen.getByText('Not confirmed')).toBeInTheDocument();
    // Ended links offer nothing to do.
    expect(screen.queryByRole('button', { name: /Old School/ })).toBeNull();
  });

  it('accepts or declines an invite, cancels a request and leaves', async () => {
    mine.mockResolvedValue({
      associations: [
        row('anna', 'Anna Institute', { status: 'pending', initiatedBy: 'institution' }),
        row('vit', 'VIT', { status: 'pending', initiatedBy: 'institution' }),
        row('psg', 'PSG Tech', { status: 'pending' }),
        row('kaveri', 'Kaveri College'),
      ],
      nextCursor: null,
    });
    accept.mockResolvedValue({ status: 'active' });
    decline.mockResolvedValue({ status: 'rejected', endedBy: 'student' });
    withdraw.mockResolvedValue({ status: 'withdrawn', endedBy: 'student' });
    render(<MyInstitutionsPage />);

    fireEvent.click(await screen.findByRole('button', { name: 'Accept invite from Anna Institute' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Anna Institute now confirms you.');
    expect(accept).toHaveBeenCalledWith('anna');

    fireEvent.click(screen.getByRole('button', { name: 'Decline invite from VIT' }));
    expect(await screen.findByText('You declined')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel request to PSG Tech' }));
    expect(await screen.findByText('Request cancelled.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Leave Kaveri College' }));
    expect(await screen.findByText('You are no longer listed by Kaveri College.')).toBeInTheDocument();
    expect(withdraw).toHaveBeenCalledWith('kaveri');
  });

  it('explains an empty list and how to join', async () => {
    mine.mockResolvedValue({ associations: [], nextCursor: null });
    render(<MyInstitutionsPage />);
    expect(await screen.findByText(/No institutions yet/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Privacy notice' })).toHaveAttribute('href', '/privacy');
  });

  it('pages with "Show more"', async () => {
    mine
      .mockResolvedValueOnce({ associations: [row('a', 'Alpha College')], nextCursor: 'c1' })
      .mockResolvedValueOnce({ associations: [row('b', 'Beta College')], nextCursor: null });
    render(<MyInstitutionsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    expect(await screen.findByRole('link', { name: 'Beta College' })).toBeInTheDocument();
    expect(mine).toHaveBeenLastCalledWith('c1');
  });

  // apiClient rejects with an ApiError whose status is at the top level.
  it('says when a non-personal account opens it', async () => {
    mine.mockRejectedValue(new ApiError('Forbidden', { status: 403 }));
    render(<MyInstitutionsPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('This page is for personal accounts.');
  });

  it('asks to sign in again when the session has ended', async () => {
    mine.mockRejectedValue(new ApiError('Session Expired', { status: 401 }));
    render(<MyInstitutionsPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Please sign in again.');
  });

  it('keeps the general message for other failures', async () => {
    mine.mockRejectedValue(new ApiError('Server error', { status: 500 }));
    render(<MyInstitutionsPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Your institutions could not be loaded.');
  });
});
