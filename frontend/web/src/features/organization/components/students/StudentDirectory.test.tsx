import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { listAcademic } from '@/features/organization/api/academic';
import { fetchStudentDirectory, studyYearLabel, updateStudentDetails, type StudentCard } from '@/features/organization/api/associations';
import StudentDirectory, { SEARCH_DEBOUNCE_MS } from './StudentDirectory';
import { ApiError } from '@/shared/api-client/client';

jest.mock('@/features/organization/api/academic', () => ({ ...jest.requireActual('@/features/organization/api/academic'), listAcademic: jest.fn() }));
jest.mock('@/features/organization/api/associations', () => ({
  ...jest.requireActual('@/features/organization/api/associations'),
  fetchStudentDirectory: jest.fn(),
  updateStudentDetails: jest.fn(),
}));

const academic = listAcademic as jest.MockedFunction<typeof listAcademic>;
const fetchPage = fetchStudentDirectory as jest.MockedFunction<typeof fetchStudentDirectory>;
const update = updateStudentDetails as jest.MockedFunction<typeof updateStudentDetails>;

const student = (id: string, fullName: string, extra: Partial<StudentCard> = {}): StudentCard => ({
  id,
  relationshipType: 'current_student',
  person: { userId: `u-${id}`, fullName, username: `user${id}`, avatarUrl: null },
  department: { id: 'd1', name: 'Computer Science' },
  course: { id: 'c1', name: 'B.Tech AI' },
  admissionYear: 2025,
  yearOfStudy: 2,
  ...extra,
});

const NO_FILTERS = { department: null, year: null, q: null };

beforeEach(() => {
  jest.clearAllMocks();
  academic.mockResolvedValue({
    departments: [
      { id: 'd1', code: 'CS', name: 'Computer Science' },
      { id: 'd2', code: 'ME', name: 'Mechanical' },
    ],
    courses: [
      { id: 'c1', name: 'B.Tech AI', type: 'degree', duration: '4 years', level: 'ug', departmentId: 'd1' },
      { id: 'c2', name: 'M.Tech Thermal', type: 'degree', duration: '2 years', level: 'pg', departmentId: 'd2' },
    ],
  });
});

describe('studyYearLabel', () => {
  it('reads 1st to 4th year, later years, alumni and unknown', () => {
    expect(studyYearLabel(1, 'current_student')).toBe('1st year');
    expect(studyYearLabel(2, 'current_student')).toBe('2nd year');
    expect(studyYearLabel(3, 'current_student')).toBe('3rd year');
    expect(studyYearLabel(4, 'current_student')).toBe('4th year');
    expect(studyYearLabel(5, 'research_scholar')).toBe('5th year');
    expect(studyYearLabel(null, 'alumni')).toBe('Alumni');
    expect(studyYearLabel(null, 'current_student')).toBeNull();
  });
});

describe('Student Directory', () => {
  it('shows a loading state, then cards with department, course, year and a profile link', async () => {
    fetchPage.mockResolvedValue({
      students: [student('a', 'Asha Raman'), student('b', 'Bala K', { relationshipType: 'alumni', yearOfStudy: null, department: null, course: null })],
      nextCursor: null,
    });
    render(<StudentDirectory onNotice={jest.fn()} />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading students…');

    const list = await screen.findByRole('list', { name: 'Students' });
    const [asha, bala] = within(list).getAllByRole('listitem');
    expect(asha).toHaveTextContent('Asha Raman');
    expect(asha).toHaveTextContent('Computer Science');
    expect(asha).toHaveTextContent('B.Tech AI');
    expect(asha).toHaveTextContent('2nd year');
    expect(within(asha).getByRole('link', { name: 'View profile of Asha Raman' })).toHaveAttribute('href', '/profile/usera');
    expect(bala).toHaveTextContent('Alumni');
    expect(bala).toHaveTextContent('Department not set');
    expect(fetchPage).toHaveBeenCalledWith(NO_FILTERS, null);
  });

  it('says so when the institution has no students yet', async () => {
    fetchPage.mockResolvedValue({ students: [], nextCursor: null });
    render(<StudentDirectory onNotice={jest.fn()} />);
    expect(await screen.findByText('No students are currently associated with your institution.')).toBeInTheDocument();
  });

  it('sends department, year and search to the server, and resets them', async () => {
    jest.useFakeTimers();
    try {
      fetchPage.mockResolvedValue({ students: [student('a', 'Asha Raman')], nextCursor: null });
      render(<StudentDirectory onNotice={jest.fn()} />);
      await screen.findByRole('list', { name: 'Students' });
      await screen.findByRole('option', { name: 'Mechanical' });

      fireEvent.change(screen.getByLabelText('Department'), { target: { value: 'd2' } });
      await waitFor(() => expect(fetchPage).toHaveBeenLastCalledWith({ department: 'd2', year: null, q: null }, null));
      fireEvent.change(screen.getByLabelText('Academic year'), { target: { value: 'alumni' } });
      await waitFor(() => expect(fetchPage).toHaveBeenLastCalledWith({ department: 'd2', year: 'alumni', q: null }, null));

      fetchPage.mockResolvedValue({ students: [], nextCursor: null });
      fireEvent.change(screen.getByLabelText('Search'), { target: { value: '  asha ' } });
      const calls = fetchPage.mock.calls.length;
      act(() => jest.advanceTimersByTime(SEARCH_DEBOUNCE_MS - 50));
      expect(fetchPage.mock.calls.length).toBe(calls); // still typing
      act(() => jest.advanceTimersByTime(100));
      await waitFor(() => expect(fetchPage).toHaveBeenLastCalledWith({ department: 'd2', year: 'alumni', q: 'asha' }, null));

      // Filtered and empty: a different message, with a way back.
      const none = await screen.findByText('No students match the selected filters.');
      fetchPage.mockResolvedValue({ students: [student('a', 'Asha Raman')], nextCursor: null });
      fireEvent.click(within(none.parentElement as HTMLElement).getByRole('button', { name: 'Reset filters' }));
      await waitFor(() => expect(fetchPage).toHaveBeenLastCalledWith(NO_FILTERS, null));
      expect(screen.getByLabelText('Search')).toHaveValue('');
      expect(screen.getByLabelText('Department')).toHaveValue('');
    } finally {
      jest.useRealTimers();
    }
  });

  it('shows an error with Try again', async () => {
    fetchPage.mockRejectedValueOnce(new ApiError('Request failed', { status: 500 }));
    fetchPage.mockResolvedValueOnce({ students: [student('a', 'Asha Raman')], nextCursor: null });
    render(<StudentDirectory onNotice={jest.fn()} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be loaded');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Asha Raman')).toBeInTheDocument();
  });

  it('asks a signed-out admin to sign in', async () => {
    fetchPage.mockRejectedValue(new ApiError('Request failed', { status: 403 }));
    render(<StudentDirectory onNotice={jest.fn()} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Please sign in to your institution account.');
    expect(screen.getByRole('link', { name: 'Institution sign in' })).toHaveAttribute('href', '/org/login');
  });

  it('pages with "Show more"', async () => {
    fetchPage
      .mockResolvedValueOnce({ students: [student('a', 'Asha Raman')], nextCursor: 'c1' })
      .mockResolvedValueOnce({ students: [student('b', 'Bala K')], nextCursor: null });
    render(<StudentDirectory onNotice={jest.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    expect(await screen.findByText('Bala K')).toBeInTheDocument();
    expect(screen.getByText('Asha Raman')).toBeInTheDocument();
    expect(fetchPage).toHaveBeenLastCalledWith(NO_FILTERS, 'c1');
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it('edits department, course and admission year; a course picks its department', async () => {
    const onNotice = jest.fn();
    fetchPage.mockResolvedValue({
      students: [student('a', 'Asha Raman', { department: null, course: null, admissionYear: null, yearOfStudy: null })],
      nextCursor: null,
    });
    update.mockResolvedValue({
      department: { id: 'd2', name: 'Mechanical' },
      course: { id: 'c2', name: 'M.Tech Thermal' },
      admissionYear: 2026,
      yearOfStudy: 1,
    });
    render(<StudentDirectory onNotice={onNotice} />);
    await screen.findByRole('option', { name: 'Mechanical' });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit details for Asha Raman' }));

    const form = screen.getByRole('group', { name: 'Details for Asha Raman' });
    fireEvent.change(within(form).getByLabelText('Course'), { target: { value: 'c2' } });
    expect(within(form).getByLabelText('Department')).toHaveValue('d2');
    fireEvent.change(within(form).getByLabelText('Admission year'), { target: { value: '20x6' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save details' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent('four-digit year');
    expect(update).not.toHaveBeenCalled();

    fireEvent.change(within(form).getByLabelText('Admission year'), { target: { value: '2026' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save details' }));
    await waitFor(() => expect(update).toHaveBeenCalledWith('a', { departmentId: 'd2', courseId: 'c2', admissionYear: 2026 }));
    const list = screen.getByRole('list', { name: 'Students' });
    expect(await within(list).findByText('1st year')).toBeInTheDocument();
    expect(within(list).getByText('M.Tech Thermal')).toBeInTheDocument();
    expect(onNotice).toHaveBeenLastCalledWith('Details saved for Asha Raman.');
  });

  it("shows the server's reason when details are refused", async () => {
    fetchPage.mockResolvedValue({ students: [student('a', 'Asha Raman')], nextCursor: null });
    update.mockRejectedValue({ response: { data: { message: 'That course belongs to a different department.' } } });
    render(<StudentDirectory onNotice={jest.fn()} />);
    await screen.findByRole('option', { name: 'Mechanical' });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit details for Asha Raman' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save details' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('different department');
  });
});
