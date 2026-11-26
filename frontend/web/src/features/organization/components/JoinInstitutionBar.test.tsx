import { fireEvent, render, screen } from '@testing-library/react';

import JoinInstitutionBar from './JoinInstitutionBar';
import {
  acceptInvite,
  declineInvite,
  fetchStatusWith,
  requestToJoin,
  withdrawAssociation,
} from '@/features/organization/api/associations';

jest.mock('@/features/organization/api/associations', () => ({
  ...jest.requireActual('@/features/organization/api/associations'),
  fetchStatusWith: jest.fn(),
  requestToJoin: jest.fn(),
  acceptInvite: jest.fn(),
  declineInvite: jest.fn(),
  withdrawAssociation: jest.fn(),
}));

const status = fetchStatusWith as jest.Mock;
const join = requestToJoin as jest.Mock;
const accept = acceptInvite as jest.Mock;
const decline = declineInvite as jest.Mock;
const withdraw = withdrawAssociation as jest.Mock;

const association = (extra: Record<string, unknown> = {}) => ({
  id: 'a1',
  relationshipType: 'alumni',
  status: 'pending',
  initiatedBy: 'student',
  endedBy: null,
  createdAt: '2026-11-10T10:00:00.000Z',
  updatedAt: '2026-11-10T10:00:00.000Z',
  ...extra,
});
const answer = (a: unknown, eligible = true) => ({
  institution: { id: 'i1', slug: 'kaveri', name: 'Kaveri College', logoUrl: null },
  association: a,
  eligible,
});

const renderBar = () => render(<JoinInstitutionBar slug="kaveri" name="Kaveri College" />);

beforeEach(() => {
  for (const mock of [status, join, accept, decline, withdraw]) mock.mockReset();
});

describe('Join an institution from its page', () => {
  it('asks to join with the chosen type, saying what the institution will see', async () => {
    status.mockResolvedValue(answer(null));
    join.mockResolvedValue(association({ relationshipType: 'research_scholar' }));
    renderBar();

    expect(await screen.findByText(/they see your name, photo and how you are related/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Privacy notice' })).toHaveAttribute('href', '/privacy');
    fireEvent.change(screen.getByLabelText('How you are related'), { target: { value: 'research_scholar' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ask to join' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Request sent. Kaveri College will be notified.');
    expect(join).toHaveBeenCalledWith('kaveri', 'research_scholar');
    expect(screen.getByText(/is waiting for Kaveri College/)).toBeInTheDocument();
  });

  it('lets a person cancel a request still waiting', async () => {
    status.mockResolvedValue(answer(association()));
    withdraw.mockResolvedValue(association({ status: 'withdrawn', endedBy: 'student' }));
    renderBar();

    fireEvent.click(await screen.findByRole('button', { name: 'Cancel request' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Request cancelled.');
    expect(withdraw).toHaveBeenCalledWith('a1');
    // Back to the start: they may ask again.
    expect(screen.getByRole('button', { name: 'Ask to join' })).toBeInTheDocument();
  });

  it('answers an invite from the institution', async () => {
    status.mockResolvedValue(answer(association({ initiatedBy: 'institution' })));
    accept.mockResolvedValue(association({ initiatedBy: 'institution', status: 'active' }));
    renderBar();

    expect(await screen.findByText(/invited you to confirm you are its/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }));
    expect(await screen.findByRole('status')).toHaveTextContent('You are now confirmed by Kaveri College.');
    expect(screen.getByRole('button', { name: 'Leave' })).toBeInTheDocument();
  });

  it('can decline an invite', async () => {
    status.mockResolvedValue(answer(association({ initiatedBy: 'institution' })));
    decline.mockResolvedValue(association({ initiatedBy: 'institution', status: 'rejected', endedBy: 'student' }));
    renderBar();
    fireEvent.click(await screen.findByRole('button', { name: 'Decline' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Invite declined.');
    expect(decline).toHaveBeenCalledWith('a1');
  });

  it('lets a confirmed person leave in one step', async () => {
    status.mockResolvedValue(answer(association({ status: 'active' })));
    withdraw.mockResolvedValue(association({ status: 'withdrawn', endedBy: 'student' }));
    renderBar();
    expect(await screen.findByText(/You are confirmed as/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
    expect(await screen.findByRole('status')).toHaveTextContent('You are no longer listed by Kaveri College.');
  });

  it('tells someone under 18 or of unknown age why they cannot ask', async () => {
    status.mockResolvedValue(answer(null, false));
    renderBar();
    expect(await screen.findByText(/for people aged 18 and over/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add your date of birth' })).toHaveAttribute('href', '/profile-setup');
    expect(screen.queryByRole('button', { name: 'Ask to join' })).toBeNull();
  });

  it('draws nothing for an account that cannot join (organisation, institution, signed out)', async () => {
    status.mockRejectedValue({ response: { status: 403 } });
    const { container } = renderBar();
    await new Promise((r) => setTimeout(r, 0));
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the server’s reason when a request is refused', async () => {
    status.mockResolvedValue(answer(null));
    join.mockRejectedValue({ response: { data: { message: 'There is already a request or an active association with this institution.' } } });
    renderBar();
    fireEvent.click(await screen.findByRole('button', { name: 'Ask to join' }));
    expect(await screen.findByRole('status')).toHaveTextContent('already a request');
  });
});
