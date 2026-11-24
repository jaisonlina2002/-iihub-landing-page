import { fireEvent, render, screen, within } from '@testing-library/react';

import OrgPeoplePage from './page';
import PeopleTab, { personLine } from '@/features/organization/components/PeopleTab';
import { fetchMyPagePeople, fetchPagePeople, removePagePerson } from '@/features/organization/api/affiliations';
import { ApiError } from '@/shared/api-client/client';

jest.mock('next/navigation', () => ({
  usePathname: () => '/org/people',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));
jest.mock('@/shared/layout/AppShell', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
jest.mock('@/features/organization/api/affiliations', () => ({
  fetchMyPagePeople: jest.fn(),
  fetchPagePeople: jest.fn(),
  removePagePerson: jest.fn(),
}));

const myPeople = fetchMyPagePeople as jest.Mock;
const pagePeople = fetchPagePeople as jest.Mock;
const removeMock = removePagePerson as jest.Mock;

const asha = {
  userId: 'u1', fullName: 'Asha Rao', username: 'asha', avatarUrl: null, relation: 'employee' as const,
  title: 'Firmware Engineer', current: true, startYear: 2024, endYear: null,
};
const ravi = {
  userId: 'u2', fullName: 'Ravi K', username: 'ravi', avatarUrl: null, relation: 'student' as const,
  title: 'B.E. ECE', current: false, startYear: 2015, endYear: 2018,
};

describe('personLine', () => {
  it('says what someone does or did here, in plain words', () => {
    expect(personLine(asha, 'organization')).toBe('Firmware Engineer · 2024–present');
    expect(personLine(ravi, 'institution')).toBe('Alumni · B.E. ECE · 2015–2018');
    expect(personLine({ ...asha, title: null, current: false, startYear: null, endYear: null }, 'organization')).toBe(
      'Works here (former)',
    );
  });
});

describe('People tab on a page', () => {
  beforeEach(() => pagePeople.mockReset());

  it('shows people-card skeletons (and the counts line held open) while it loads', async () => {
    let answer!: (value: unknown) => void;
    pagePeople.mockReturnValue(new Promise((r) => (answer = r)));
    render(<PeopleTab kind="organization" slug="acme" name="Acme" />);

    const skeleton = screen.getByTestId('people-skeleton');
    expect(skeleton).toHaveAttribute('aria-busy', 'true');
    expect(skeleton).toHaveTextContent('Loading people…');
    expect(screen.queryByText('Loading…')).toBeNull();

    answer({ page: { kind: 'organization', id: 'o1', slug: 'acme', name: 'Acme' }, counts: { current: 1, past: 0 }, people: [asha], nextCursor: null });
    expect(await screen.findByRole('link', { name: 'Asha Rao' })).toBeInTheDocument();
    expect(screen.queryByTestId('people-skeleton')).toBeNull();
  });

  it('shows the counts and the people, current first, with a link to each profile', async () => {
    pagePeople.mockResolvedValue({
      page: { kind: 'organization', id: 'o1', slug: 'acme', name: 'Acme' },
      counts: { current: 3, past: 1 },
      people: [asha],
      nextCursor: null,
    });
    render(<PeopleTab kind="organization" slug="acme" name="Acme" />);

    expect(await screen.findByRole('link', { name: 'Asha Rao' })).toHaveAttribute('href', '/profile/asha');
    expect(screen.getByText(/work here/).closest('p')).toHaveTextContent('3 work here · 1 worked here');
    expect(screen.getByText(/Private profiles and people under 18 are counted but\s+not listed/)).toBeInTheDocument();
  });

  it('pages with "Show more people"', async () => {
    pagePeople
      .mockResolvedValueOnce({ page: {}, counts: { current: 1, past: 1 }, people: [asha], nextCursor: 'c1' })
      .mockResolvedValueOnce({ page: {}, counts: { current: 1, past: 1 }, people: [ravi], nextCursor: null });
    render(<PeopleTab kind="institution" slug="kaveri" name="Kaveri" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Show more people' }));
    expect(await screen.findByRole('link', { name: 'Ravi K' })).toBeInTheDocument();
    expect(pagePeople).toHaveBeenLastCalledWith('institution', 'kaveri', 'c1');
    expect(screen.queryByRole('button', { name: 'Show more people' })).toBeNull();
  });

  it('an empty page explains how people appear', async () => {
    pagePeople.mockResolvedValue({ page: {}, counts: { current: 0, past: 0 }, people: [], nextCursor: null });
    render(<PeopleTab kind="organization" slug="acme" name="Acme" />);
    expect(await screen.findByText(/No one has linked their profile to Acme yet/)).toBeInTheDocument();
  });
});

describe('Admin People page', () => {
  beforeEach(() => {
    myPeople.mockReset().mockResolvedValue({
      page: { kind: 'organization', id: 'o1' },
      counts: { current: 1, past: 0 },
      people: [{ ...asha, linkedAt: '2026-11-10T10:00:00Z' }],
      nextCursor: null,
    });
    removeMock.mockReset().mockResolvedValue(undefined);
  });

  it('lists the people it may show, says who is only counted, and removes after a confirmation', async () => {
    render(<OrgPeoplePage />);

    expect(await screen.findByRole('link', { name: 'Asha Rao' })).toBeInTheDocument();
    expect(screen.getByText(/Private profiles and people under 18 are included in the counts/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Remove Asha Rao' }));
    const confirm = screen.getByRole('group', { name: 'Remove Asha Rao?' });
    expect(within(confirm).getByText(/cannot link your page again/)).toBeInTheDocument();
    fireEvent.click(within(confirm).getByRole('button', { name: 'Remove' }));

    expect(await screen.findByText('Asha Rao was removed from your page.')).toBeInTheDocument();
    expect(removeMock).toHaveBeenCalledWith('u1');
    expect(screen.queryByRole('link', { name: 'Asha Rao' })).toBeNull();
  });

  it('shows row skeletons while the list loads, and again on Try again after a failure', async () => {
    myPeople.mockRejectedValueOnce(new Error('down'));
    render(<OrgPeoplePage />);
    expect(screen.getByTestId('admin-people-skeleton')).toHaveAttribute('aria-busy', 'true');

    expect(await screen.findByRole('alert')).toHaveTextContent('People could not be loaded.');
    expect(screen.queryByRole('link', { name: 'Organisation sign in' })).toBeNull();
    myPeople.mockReturnValueOnce(new Promise(() => undefined));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByTestId('admin-people-skeleton')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('asks a signed-out visitor to sign in', async () => {
    myPeople.mockRejectedValue(new ApiError('Request failed', { status: 401 }));
    render(<OrgPeoplePage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Please sign in to your organisation account.');
  });
});
