import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import OrgStudentsPage from './page';
import {
  approveAssociation,
  changeRelationshipType,
  fetchCandidates,
  fetchDirectory,
  inviteToConfirm,
  rejectAssociation,
  removeAssociation,
} from '@/features/organization/api/associations';
import { ApiError } from '@/shared/api-client/client';

jest.mock('next/navigation', () => ({
  usePathname: () => '/org/students',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));
jest.mock('@/shared/layout/AppShell', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
jest.mock('@/features/organization/components/students/StudentDirectory', () => ({
  __esModule: true,
  default: () => <p>Student directory panel</p>,
}));
jest.mock('@/features/organization/api/associations', () => ({
  ...jest.requireActual('@/features/organization/api/associations'),
  fetchDirectory: jest.fn(),
  fetchCandidates: jest.fn(),
  inviteToConfirm: jest.fn(),
  approveAssociation: jest.fn(),
  rejectAssociation: jest.fn(),
  removeAssociation: jest.fn(),
  changeRelationshipType: jest.fn(),
}));

const directory = fetchDirectory as jest.Mock;
const candidates = fetchCandidates as jest.Mock;
const invite = inviteToConfirm as jest.Mock;
const approve = approveAssociation as jest.Mock;
const reject = rejectAssociation as jest.Mock;
const remove = removeAssociation as jest.Mock;
const changeType = changeRelationshipType as jest.Mock;

const person = (userId: string, fullName: string) => ({ userId, fullName, username: userId, avatarUrl: null });
const entry = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
  id,
  relationshipType: 'current_student',
  status: 'active',
  initiatedBy: 'student',
  endedBy: null,
  createdAt: '2026-11-10T10:00:00.000Z',
  updatedAt: '2026-11-12T10:00:00.000Z',
  person: person(`u-${id}`, name),
  ...extra,
});
const page = (associations: unknown[], counts = { active: 1, pending: 2 }, nextCursor: string | null = null) => ({
  counts,
  associations,
  nextCursor,
});

beforeEach(() => {
  for (const mock of [directory, candidates, invite, approve, reject, remove, changeType]) mock.mockReset();
});

/** The page opens on the Student Directory; the old Active list is "All confirmed". */
const openConfirmed = () => fireEvent.click(screen.getByRole('tab', { name: 'All confirmed' }));

describe('Students page', () => {
  it('opens on the Student Directory and still shows the counts', async () => {
    directory.mockResolvedValue(page([], { active: 4, pending: 3 }));
    render(<OrgStudentsPage />);
    expect(screen.getByRole('tab', { name: 'Student Directory' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Student directory panel')).toBeInTheDocument();
    expect(await screen.findByRole('tab', { name: 'Requests (3)' })).toBeInTheDocument();
    expect(screen.getByText('Confirmed').nextSibling).toHaveTextContent('4');
  });
});

describe('Students: All confirmed', () => {
  it('lists confirmed students with the counts, and filters by type', async () => {
    directory.mockResolvedValue(page([entry('a1', 'Asha Rao')]));
    render(<OrgStudentsPage />);
    openConfirmed();

    expect(await screen.findByRole('link', { name: 'Asha Rao' })).toHaveAttribute('href', '/profile/u-a1');
    expect(screen.getByText(/Current student · confirmed/)).toBeInTheDocument();
    expect(screen.getByText('Confirmed').nextSibling).toHaveTextContent('1');
    expect(screen.getByRole('tab', { name: 'Requests (2)' })).toBeInTheDocument();
    expect(directory).toHaveBeenCalledWith({ status: 'active', type: null, cursor: null });

    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'alumni' } });
    await waitFor(() => expect(directory).toHaveBeenLastCalledWith({ status: 'active', type: 'alumni', cursor: null }));
  });

  it('changes a type and tells the admin the person was told', async () => {
    directory.mockResolvedValue(page([entry('a1', 'Asha Rao')]));
    changeType.mockResolvedValue({ ...entry('a1', 'Asha Rao'), relationshipType: 'alumni' });
    render(<OrgStudentsPage />);
    openConfirmed();

    fireEvent.click(await screen.findByRole('button', { name: 'Change type for Asha Rao' }));
    fireEvent.change(screen.getByLabelText('New type for Asha Rao'), { target: { value: 'alumni' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Asha Rao is now listed as alumni. They have been told.');
    expect(changeType).toHaveBeenCalledWith('a1', 'alumni');
    expect(screen.getByText(/Alumni · confirmed/)).toBeInTheDocument();
  });

  it('removes only after a confirmation', async () => {
    directory.mockResolvedValue(page([entry('a1', 'Asha Rao')]));
    remove.mockResolvedValue({});
    render(<OrgStudentsPage />);
    openConfirmed();

    fireEvent.click(await screen.findByRole('button', { name: 'Remove Asha Rao' }));
    expect(remove).not.toHaveBeenCalled();
    const confirm = screen.getByRole('group', { name: 'Remove Asha Rao?' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Remove' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Asha Rao was removed. They have been told.');
    expect(remove).toHaveBeenCalledWith('a1');
  });

  it('pages with "Show more"', async () => {
    directory
      .mockResolvedValueOnce(page([])) // the header counts
      .mockResolvedValueOnce(page([entry('a1', 'Asha Rao')], undefined, 'c1'))
      .mockResolvedValueOnce(page([entry('a2', 'Ravi K')]));
    render(<OrgStudentsPage />);
    openConfirmed();
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    expect(await screen.findByRole('link', { name: 'Ravi K' })).toBeInTheDocument();
    expect(directory).toHaveBeenLastCalledWith({ status: 'active', type: null, cursor: 'c1' });
  });

  it('asks a signed-out admin to sign in', async () => {
    directory.mockRejectedValue(new ApiError('Request failed', { status: 401 }));
    render(<OrgStudentsPage />);
    openConfirmed();
    expect(await screen.findByRole('alert')).toHaveTextContent('Please sign in to your institution account.');
    expect(screen.getByRole('link', { name: 'Institution sign in' })).toHaveAttribute('href', '/org/login');
  });
});

describe('Students: Requests', () => {
  it('approves or declines a request, and cancels the institution’s own invite', async () => {
    directory.mockResolvedValue(
      page([
        entry('r1', 'Meera S', { status: 'pending', relationshipType: 'alumni' }),
        entry('r2', 'Karan P', { status: 'pending' }),
        entry('i1', 'Divya N', { status: 'pending', initiatedBy: 'institution' }),
      ]),
    );
    approve.mockResolvedValue({});
    reject.mockResolvedValue({});
    remove.mockResolvedValue({});
    render(<OrgStudentsPage />);
    fireEvent.click(screen.getByRole('tab', { name: /Requests/ }));
    await waitFor(() => expect(directory).toHaveBeenLastCalledWith({ status: 'pending', type: null, cursor: null }));
    expect(await screen.findByText(/Asked to join as alumni/)).toBeInTheDocument();
    expect(screen.getByText(/Invited as current student · waiting for them/)).toBeInTheDocument();
    // The person answers an invite; the institution cannot approve its own.
    expect(screen.queryByRole('button', { name: 'Approve Divya N' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Approve Meera S' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Meera S is confirmed as alumni.');
    expect(approve).toHaveBeenCalledWith('r1');

    fireEvent.click(screen.getByRole('button', { name: 'Decline Karan P' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent("Karan P's request was declined."));
    expect(reject).toHaveBeenCalledWith('r2');

    fireEvent.click(screen.getByRole('button', { name: 'Cancel invite to Divya N' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Your invite to Divya N was cancelled.'));
    expect(remove).toHaveBeenCalledWith('i1');
  });

  it('shows the server’s reason when a request already changed', async () => {
    directory.mockResolvedValue(page([entry('r1', 'Meera S', { status: 'pending' })]));
    approve.mockRejectedValue({ response: { data: { message: 'This association has already changed. Refresh to see where it stands.' } } });
    render(<OrgStudentsPage />);
    fireEvent.click(screen.getByRole('tab', { name: /Requests/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Approve Meera S' }));
    expect(await screen.findByRole('status')).toHaveTextContent('already changed');
  });
});

describe('Students: From profiles', () => {
  it('invites a person with the suggested type, or one the admin picks', async () => {
    directory.mockResolvedValue(page([]));
    candidates.mockResolvedValue({
      people: [
        { ...person('u1', 'Asha Rao'), title: 'B.Tech CSE', current: false, startYear: 2019, endYear: 2023, suggestedType: 'alumni' },
        { ...person('u2', 'Ravi K'), title: null, current: true, startYear: 2024, endYear: null, suggestedType: 'current_student' },
      ],
      nextCursor: null,
    });
    invite.mockResolvedValue({});
    render(<OrgStudentsPage />);
    fireEvent.click(screen.getByRole('tab', { name: 'From profiles' }));

    expect(await screen.findByText('B.Tech CSE · 2019–2023')).toBeInTheDocument();
    expect(screen.getByText('2024–present')).toBeInTheDocument();
    expect(screen.getByLabelText('Type for Asha Rao')).toHaveValue('alumni');

    fireEvent.click(screen.getByRole('button', { name: 'Invite Asha Rao' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Asha Rao was invited to confirm as alumni.');
    expect(invite).toHaveBeenCalledWith('u1', 'alumni');
    expect(screen.queryByRole('link', { name: 'Asha Rao' })).toBeNull();

    fireEvent.change(screen.getByLabelText('Type for Ravi K'), { target: { value: 'research_scholar' } });
    fireEvent.click(screen.getByRole('button', { name: 'Invite Ravi K' }));
    await waitFor(() => expect(invite).toHaveBeenLastCalledWith('u2', 'research_scholar'));
  });

  it('explains an empty list', async () => {
    directory.mockResolvedValue(page([]));
    candidates.mockResolvedValue({ people: [], nextCursor: null });
    render(<OrgStudentsPage />);
    fireEvent.click(screen.getByRole('tab', { name: 'From profiles' }));
    expect(await screen.findByText(/No one to invite right now/)).toBeInTheDocument();
  });
});
