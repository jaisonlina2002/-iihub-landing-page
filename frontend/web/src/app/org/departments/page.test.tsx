import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { OrgSessionContext } from '@/features/organization/components/org-session';
import DepartmentsPage from './page';
import {
  AcademicError,
  createDepartment,
  listAcademic,
  type AcademicLists,
  type CourseRecord,
  type DepartmentRecord,
} from '@/features/organization/api/academic';

jest.mock('next/navigation', () => ({
  usePathname: () => '/org/departments',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));

jest.mock('@/features/organization/api/academic', () => {
  const actual = jest.requireActual('@/features/organization/api/academic');
  return { ...actual, listAcademic: jest.fn(), createDepartment: jest.fn() };
});

const mockedList = listAcademic as jest.MockedFunction<typeof listAcademic>;
const mockedCreate = createDepartment as jest.MockedFunction<typeof createDepartment>;

const dept = (id: string, code: string, name: string): DepartmentRecord => ({ id, code, name });
const course = (id: string, name: string, departmentId: string | null, level: CourseRecord['level'] = 'ug'): CourseRecord => ({
  id,
  name,
  type: 'degree',
  duration: '3 years',
  level,
  departmentId,
});
const lists = (departments: DepartmentRecord[], courses: CourseRecord[] = []): AcademicLists => ({ departments, courses });

const renderPage = (kind: 'institution' | 'organization' | undefined, status: 'ready' | 'loading' = 'ready') =>
  render(
    <OrgSessionContext.Provider value={{ status, kind }}>
      <DepartmentsPage />
    </OrgSessionContext.Provider>,
  );

beforeEach(() => {
  jest.clearAllMocks();
  mockedList.mockResolvedValue(lists([]));
});

describe('Departments & courses (institutions only)', () => {
  it('shows a locked card for an organisation and never calls the API', async () => {
    renderPage('organization');
    expect(await screen.findByRole('heading', { name: 'Institutions only' })).toBeInTheDocument();
    expect(mockedList).not.toHaveBeenCalled();
  });

  it('shows departments as cards with their course counts, previews and links', async () => {
    mockedList.mockResolvedValue(
      lists(
        [dept('d1', 'CS', 'Computer Science'), dept('d2', 'MECH', 'Mechanical Engineering')],
        [
          course('c1', 'B.Sc. Computer Science', 'd1'),
          course('c2', 'M.Sc. Computer Science', 'd1', 'pg'),
          course('c3', 'B.Sc. CS with AI', 'd1'),
          course('c4', 'Ph.D. Computer Science', 'd1', 'doctorate'),
          course('c5', 'B.Com', null),
        ],
      ),
    );
    renderPage('institution');

    const grid = await screen.findByRole('list', { name: 'Departments' });
    const cs = within(grid).getByRole('link', { name: /Computer Science/ });
    expect(cs).toHaveAttribute('href', '/org/departments/d1');
    expect(cs).toHaveTextContent('4 courses');
    expect(cs).toHaveTextContent('UG 2 · PG 1 · Doctorate 1');
    // The first three, then how many more.
    expect(cs).toHaveTextContent('B.Sc. Computer Science · M.Sc. Computer Science · B.Sc. CS with AI · +1 more');

    const mech = within(grid).getByRole('link', { name: /Mechanical Engineering/ });
    expect(mech).toHaveTextContent('0 courses');
    expect(mech).toHaveTextContent('No courses yet');

    // A course in no department has its own card.
    const general = within(grid).getByRole('link', { name: /Institution-wide/ });
    expect(general).toHaveAttribute('href', '/org/departments/general');
    expect(general).toHaveTextContent('1 course');
    expect(screen.getByText('2 of 50')).toBeInTheDocument();
  });

  it('says what to do when there are no departments', async () => {
    renderPage('institution');
    expect(await screen.findByText(/No departments yet/)).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Departments' })).toBeNull();
  });

  it('adds a department and reloads the cards', async () => {
    mockedCreate.mockResolvedValue(dept('d9', 'ECE', 'Electronics'));
    renderPage('institution');
    await screen.findByText(/No departments yet/);
    mockedList.mockResolvedValue(lists([dept('d9', 'ECE', 'Electronics')]));

    fireEvent.change(screen.getByLabelText('Code'), { target: { value: 'ece' } });
    fireEvent.change(screen.getByLabelText('Department name'), { target: { value: 'Electronics' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    await waitFor(() => expect(mockedCreate).toHaveBeenCalledWith({ code: 'ECE', name: 'Electronics' }));
    expect(await screen.findByRole('link', { name: /Electronics/ })).toHaveAttribute('href', '/org/departments/d9');
  });

  it('shows the server message when loading fails, with a retry', async () => {
    mockedList.mockRejectedValueOnce(new AcademicError('This page is for institution admins.', 403));
    renderPage('institution');
    expect(await screen.findByRole('alert')).toHaveTextContent('This page is for institution admins.');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/No departments yet/)).toBeInTheDocument();
  });
});
