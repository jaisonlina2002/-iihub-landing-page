import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { OrgSessionContext } from '@/features/organization/components/org-session';
import DepartmentPage from './page';
import {
  createCourse,
  deleteCourse,
  deleteDepartment,
  listAcademic,
  updateCourse,
  type AcademicLists,
  type CourseRecord,
} from '@/features/organization/api/academic';

const push = jest.fn();
let id = 'd1';
jest.mock('next/navigation', () => ({
  usePathname: () => `/org/departments/${id}`,
  useParams: () => ({ id }),
  useRouter: () => ({ push, replace: jest.fn() }),
}));

jest.mock('@/features/organization/api/academic', () => {
  const actual = jest.requireActual('@/features/organization/api/academic');
  return {
    ...actual,
    listAcademic: jest.fn(),
    createCourse: jest.fn(),
    updateCourse: jest.fn(),
    deleteCourse: jest.fn(),
    deleteDepartment: jest.fn(),
  };
});

const mockedList = listAcademic as jest.MockedFunction<typeof listAcademic>;
const mockedCreate = createCourse as jest.MockedFunction<typeof createCourse>;
const mockedUpdate = updateCourse as jest.MockedFunction<typeof updateCourse>;
const mockedDeleteCourse = deleteCourse as jest.MockedFunction<typeof deleteCourse>;
const mockedDeleteDept = deleteDepartment as jest.MockedFunction<typeof deleteDepartment>;

const course = (cid: string, name: string, departmentId: string | null, level: CourseRecord['level']): CourseRecord => ({
  id: cid,
  name,
  type: 'degree',
  duration: '3 years',
  level,
  departmentId,
});

const LISTS: AcademicLists = {
  departments: [
    { id: 'd1', code: 'CS', name: 'Computer Science' },
    { id: 'd2', code: 'COM', name: 'Commerce' },
  ],
  courses: [
    course('c1', 'B.Sc. Computer Science', 'd1', 'ug'),
    course('c2', 'M.Sc. Computer Science', 'd1', 'pg'),
    course('c3', 'Ph.D. Computer Science', 'd1', 'doctorate'),
    course('c4', 'B.Sc. Physics (old)', 'd1', null),
    course('c5', 'B.Com', 'd2', 'ug'),
    course('c6', 'Foundation year', null, 'ug'),
  ],
};

const renderPage = () =>
  render(
    <OrgSessionContext.Provider value={{ status: 'ready', kind: 'institution' }}>
      <DepartmentPage />
    </OrgSessionContext.Provider>,
  );

beforeEach(() => {
  jest.clearAllMocks();
  id = 'd1';
  mockedList.mockResolvedValue(LISTS);
});

describe('A department and its courses', () => {
  it('shows only its own courses, grouped UG / PG / Doctorate, with a way back', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { level: 1, name: 'Computer Science' })).toBeInTheDocument();
    expect(screen.getByText('4 courses.')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Undergraduate' })).getByText('B.Sc. Computer Science')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Postgraduate' })).getByText('M.Sc. Computer Science')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Doctorate' })).getByText('Ph.D. Computer Science')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Level not set' })).getByText('B.Sc. Physics (old)')).toBeInTheDocument();
    // Another department's course, and the institution-wide one, are not here.
    expect(screen.queryByText('B.Com')).toBeNull();
    expect(screen.queryByText('Foundation year')).toBeNull();
    expect(screen.getByRole('link', { name: /All departments/ })).toHaveAttribute('href', '/org/departments');
  });

  it('adds a course straight into this department, with its level', async () => {
    mockedCreate.mockResolvedValue(course('c9', 'B.Sc. CS with AI', 'd1', 'ug'));
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'Computer Science' });

    expect(screen.getByLabelText('Department')).toHaveValue('d1');
    fireEvent.change(screen.getByLabelText('Course name'), { target: { value: 'B.Sc. CS with AI' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add course' }));
    // A level is required (the form will not submit without one).
    expect(screen.getByLabelText('Level')).toBeRequired();
    expect(mockedCreate).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Level'), { target: { value: 'ug' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add course' }));
    await waitFor(() =>
      expect(mockedCreate).toHaveBeenCalledWith({
        name: 'B.Sc. CS with AI',
        level: 'ug',
        type: 'degree',
        duration: '3 years',
        departmentId: 'd1',
      }),
    );
    expect(await screen.findByRole('status')).toHaveTextContent('Added B.Sc. CS with AI.');
  });

  it('edits a course level and removes a course', async () => {
    mockedUpdate.mockResolvedValue(course('c4', 'B.Sc. Physics (old)', 'd1', 'ug'));
    mockedDeleteCourse.mockResolvedValue(undefined);
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'Computer Science' });

    fireEvent.click(screen.getByRole('button', { name: 'Edit B.Sc. Physics (old)' }));
    fireEvent.change(screen.getByLabelText('Edit level'), { target: { value: 'ug' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mockedUpdate).toHaveBeenCalledWith('c4', expect.objectContaining({ level: 'ug' })));

    fireEvent.click(screen.getByRole('button', { name: 'Remove M.Sc. Computer Science' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm remove' }));
    await waitFor(() => expect(mockedDeleteCourse).toHaveBeenCalledWith('c2'));
  });

  it('removing the department goes back to the list', async () => {
    mockedDeleteDept.mockResolvedValue(undefined);
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'Computer Science' });
    fireEvent.click(screen.getByRole('button', { name: 'Remove department' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm remove' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/org/departments'));
    expect(mockedDeleteDept).toHaveBeenCalledWith('d1');
  });

  it('handles a department with no courses', async () => {
    id = 'd2';
    mockedList.mockResolvedValue({ ...LISTS, courses: [] });
    renderPage();
    expect(await screen.findByText(/No courses in this department yet/)).toBeInTheDocument();
  });

  it('shows the institution-wide group, and says so for an unknown department', async () => {
    id = 'general';
    const first = renderPage();
    expect(await screen.findByRole('heading', { level: 1, name: 'Institution-wide' })).toBeInTheDocument();
    expect(screen.getByText('Foundation year')).toBeInTheDocument();
    expect(screen.queryByText('B.Com')).toBeNull();
    first.unmount();

    id = 'missing';
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Department not found' })).toBeInTheDocument();
  });
});
