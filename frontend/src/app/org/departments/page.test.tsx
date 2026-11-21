import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { OrgSessionContext } from '@/features/organization/components/org-session';
import DepartmentsPage from './page';
import {
  AcademicError,
  createDepartment,
  deleteDepartment,
  listAcademic,
  updateDepartment,
  type AcademicLists,
  type DepartmentRecord,
} from '@/features/organization/api/academic';

jest.mock('next/navigation', () => ({
  usePathname: () => '/org/departments',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));

jest.mock('@/features/organization/api/academic', () => {
  const actual = jest.requireActual('@/features/organization/api/academic');
  return {
    ...actual,
    listAcademic: jest.fn(),
    createDepartment: jest.fn(),
    updateDepartment: jest.fn(),
    deleteDepartment: jest.fn(),
  };
});

const mockedList = listAcademic as jest.MockedFunction<typeof listAcademic>;
const mockedCreate = createDepartment as jest.MockedFunction<typeof createDepartment>;
const mockedUpdate = updateDepartment as jest.MockedFunction<typeof updateDepartment>;
const mockedDelete = deleteDepartment as jest.MockedFunction<typeof deleteDepartment>;

const dept = (id: string, code: string, name: string): DepartmentRecord => ({ id, code, name });
const lists = (departments: DepartmentRecord[]): AcademicLists => ({ departments, courses: [] });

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

describe('Departments page (institutions only)', () => {
  it('shows a locked card for an organisation and never calls the API', async () => {
    renderPage('organization');

    expect(await screen.findByRole('heading', { name: 'Institutions only' })).toBeInTheDocument();
    expect(mockedList).not.toHaveBeenCalled();
    expect(screen.getAllByRole('link', { name: 'Dashboard' }).some((l) => l.getAttribute('href') === '/org/dashboard')).toBe(true);
  });

  it('lists departments with their codes and the 50-cap count', async () => {
    mockedList.mockResolvedValue(lists([dept('d1', 'CSE', 'Computer Science and Engineering'), dept('d2', 'ME', 'Mechanical Engineering')]));
    renderPage('institution');

    expect(await screen.findByText('Computer Science and Engineering')).toBeInTheDocument();
    expect(screen.getByText('Mechanical Engineering')).toBeInTheDocument();
    expect(screen.getByText('CSE')).toBeInTheDocument();
    expect(screen.getByText('2 of 50')).toBeInTheDocument();
  });

  it('adds a department, upper-casing the code, and refreshes the list', async () => {
    mockedList.mockResolvedValue(lists([]));
    mockedCreate.mockResolvedValue(dept('d9', 'CSE', 'Computer Science and Engineering'));
    renderPage('institution');

    fireEvent.change(await screen.findByPlaceholderText('CSE'), { target: { value: ' cse ' } });
    fireEvent.change(screen.getByLabelText('Department name'), { target: { value: 'Computer Science and Engineering' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    await waitFor(() =>
      expect(mockedCreate).toHaveBeenCalledWith({ code: 'CSE', name: 'Computer Science and Engineering' }),
    );
    // Once for the first load, once for the refresh after the add.
    await waitFor(() => expect(mockedList).toHaveBeenCalledTimes(2));
  });

  it('shows the server’s 409 inline when the code is taken', async () => {
    mockedCreate.mockRejectedValue(new AcademicError('A department with that code already exists.', 409));
    renderPage('institution');

    fireEvent.change(await screen.findByPlaceholderText('CSE'), { target: { value: 'CSE' } });
    fireEvent.change(screen.getByLabelText('Department name'), { target: { value: 'Duplicate' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('A department with that code already exists.');
  });

  it('edits a department inline and saves through the API', async () => {
    mockedList.mockResolvedValue(lists([dept('d1', 'CSE', 'Computer Science')]));
    mockedUpdate.mockResolvedValue(dept('d1', 'CSE', 'Computer Science and Engineering'));
    renderPage('institution');

    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('Edit department name'), { target: { value: 'Computer Science and Engineering' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() =>
      expect(mockedUpdate).toHaveBeenCalledWith('d1', { code: 'CSE', name: 'Computer Science and Engineering' }),
    );
  });

  it('deletes only after a two-step confirm', async () => {
    mockedList.mockResolvedValue(lists([dept('d1', 'CSE', 'Computer Science')]));
    mockedDelete.mockResolvedValue(undefined);
    renderPage('institution');

    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    expect(mockedDelete).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Confirm remove' }));
    await waitFor(() => expect(mockedDelete).toHaveBeenCalledWith('d1'));
  });

  it('names an empty list honestly', async () => {
    renderPage('institution');

    expect(await screen.findByText('No departments yet. Add the first one above.')).toBeInTheDocument();
  });

  it('shows a load failure with a retry', async () => {
    mockedList.mockRejectedValueOnce(new AcademicError('Cannot reach the server. Check your connection.', undefined));
    renderPage('institution');

    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot reach the server');
    mockedList.mockResolvedValueOnce(lists([]));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No departments yet. Add the first one above.')).toBeInTheDocument();
  });
});
