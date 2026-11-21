import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { OrgSessionContext } from '@/features/organization/components/org-session';
import CoursesPage from './page';
import {
  AcademicError,
  createCourse,
  deleteCourse,
  listAcademic,
  updateCourse,
  type AcademicLists,
  type CourseRecord,
  type DepartmentRecord,
} from '@/features/organization/api/academic';

jest.mock('next/navigation', () => ({
  usePathname: () => '/org/courses',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));

jest.mock('@/features/organization/api/academic', () => {
  const actual = jest.requireActual('@/features/organization/api/academic');
  return {
    ...actual,
    listAcademic: jest.fn(),
    createCourse: jest.fn(),
    updateCourse: jest.fn(),
    deleteCourse: jest.fn(),
  };
});

const mockedList = listAcademic as jest.MockedFunction<typeof listAcademic>;
const mockedCreate = createCourse as jest.MockedFunction<typeof createCourse>;
const mockedUpdate = updateCourse as jest.MockedFunction<typeof updateCourse>;
const mockedDelete = deleteCourse as jest.MockedFunction<typeof deleteCourse>;

const dept = (id: string, code: string, name: string): DepartmentRecord => ({ id, code, name });
const course = (id: string, name: string, departmentId: string | null): CourseRecord => ({
  id,
  name,
  type: 'degree',
  duration: '4 years',
  departmentId,
});
const lists = (courses: CourseRecord[], departments: DepartmentRecord[] = []): AcademicLists => ({
  departments,
  courses,
});

const renderPage = (kind: 'institution' | 'organization' | undefined = 'institution') =>
  render(
    <OrgSessionContext.Provider value={{ status: 'ready', kind }}>
      <CoursesPage />
    </OrgSessionContext.Provider>,
  );

beforeEach(() => {
  jest.clearAllMocks();
  mockedList.mockResolvedValue(lists([]));
});

describe('Courses page (institutions only)', () => {
  it('shows a locked card for an organisation and never calls the API', async () => {
    renderPage('organization');

    expect(await screen.findByRole('heading', { name: 'Institutions only' })).toBeInTheDocument();
    expect(mockedList).not.toHaveBeenCalled();
  });

  it('lists programmes with type, duration and department, or institution-wide', async () => {
    mockedList.mockResolvedValue(
      lists(
        [course('c1', 'B.Tech CSE', 'd1'), course('c2', 'Interdisciplinary Certificate', null)],
        [dept('d1', 'CSE', 'Computer Science and Engineering')],
      ),
    );
    renderPage('institution');

    expect(await screen.findByText('B.Tech CSE')).toBeInTheDocument();
    expect(screen.getByText(/Degree · 4 years · Computer Science and Engineering/)).toBeInTheDocument();
    expect(screen.getByText('Degree · 4 years · Institution-wide')).toBeInTheDocument();
    expect(screen.getByText('2 of 200')).toBeInTheDocument();
  });

  it('creates a programme with the department picked, and refreshes', async () => {
    mockedList.mockResolvedValue(lists([], [dept('d1', 'CSE', 'Computer Science and Engineering')]));
    mockedCreate.mockResolvedValue(course('c9', 'B.Tech CSE', 'd1'));
    renderPage('institution');

    fireEvent.change(await screen.findByLabelText('Programme name'), { target: { value: 'B.Tech CSE' } });
    fireEvent.change(screen.getByLabelText('Department'), { target: { value: 'd1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    await waitFor(() =>
      expect(mockedCreate).toHaveBeenCalledWith({ name: 'B.Tech CSE', type: 'degree', duration: '4 years', departmentId: 'd1' }),
    );
    await waitFor(() => expect(mockedList).toHaveBeenCalledTimes(2));
  });

  it('clears the department link when Institution-wide is picked', async () => {
    mockedList.mockResolvedValue(lists([course('c1', 'B.Tech CSE', 'd1')], [dept('d1', 'CSE', 'Computer Science and Engineering')]));
    mockedUpdate.mockResolvedValue(course('c1', 'B.Tech CSE', null));
    renderPage('institution');

    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('Edit department'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() =>
      expect(mockedUpdate).toHaveBeenCalledWith('c1', { name: 'B.Tech CSE', type: 'degree', duration: '4 years', departmentId: null }),
    );
  });

  it('deletes only after a two-step confirm', async () => {
    mockedList.mockResolvedValue(lists([course('c1', 'B.Tech CSE', null)]));
    mockedDelete.mockResolvedValue(undefined);
    renderPage('institution');

    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    expect(mockedDelete).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Confirm remove' }));
    await waitFor(() => expect(mockedDelete).toHaveBeenCalledWith('c1'));
  });

  it('shows the server error inline when the update fails', async () => {
    mockedList.mockResolvedValue(lists([course('c1', 'B.Tech CSE', null)]));
    mockedUpdate.mockRejectedValue(new AcademicError('Something went wrong. Please try again.', 500));
    renderPage('institution');

    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('names an empty list honestly', async () => {
    renderPage('institution');

    expect(await screen.findByText('No programmes yet. Add the first one above.')).toBeInTheDocument();
  });
});
