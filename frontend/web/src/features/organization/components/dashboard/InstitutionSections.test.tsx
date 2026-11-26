import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { AcademicError, listAcademic, type AcademicLists } from '@/features/organization/api/academic';
import { listPublished } from '@/features/post/api';
import InstitutionSections from './InstitutionSections';

jest.mock('@/features/organization/api/academic', () => ({ ...jest.requireActual('@/features/organization/api/academic'), listAcademic: jest.fn() }));
jest.mock('@/features/post/api', () => ({ ...jest.requireActual('@/features/post/api'), listPublished: jest.fn() }));

const mockedAcademic = listAcademic as jest.MockedFunction<typeof listAcademic>;
const mockedPublished = listPublished as jest.MockedFunction<typeof listPublished>;

const LISTS: AcademicLists = {
  departments: [
    { id: 'd1', code: 'CS', name: 'Computer Science' },
    { id: 'd2', code: 'COM', name: 'Commerce' },
  ],
  courses: [
    { id: 'c1', name: 'B.Sc. Computer Science', type: 'degree', duration: '3 years', level: 'ug', departmentId: 'd1' },
    { id: 'c2', name: 'B.Com', type: 'degree', duration: '3 years', level: 'ug', departmentId: 'd2' },
    { id: 'c3', name: 'M.Sc. Computer Science', type: 'degree', duration: '2 years', level: 'pg', departmentId: 'd1' },
    { id: 'c4', name: 'Ph.D. Commerce', type: 'doctoral', duration: '5 years', level: 'doctorate', departmentId: 'd2' },
    { id: 'c5', name: 'Old diploma', type: 'diploma', duration: '1 year', level: null, departmentId: null },
  ],
  patents: { filed: 642, published: 503, granted: 101, updatedAt: '2026-11-19T00:00:00.000Z' },
};

const post = (id: string, title: string, audience: string) => ({
  id,
  accountType: 'institution',
  postType: 'ug_stem_project',
  status: 'published',
  title,
  body: null,
  details: {},
  version: 1,
  publishedAt: '2026-11-18T00:00:00.000Z',
  audience,
  likes: 0,
  comments: 0,
  reshares: 0,
});

beforeEach(() => {
  jest.clearAllMocks();
  mockedAcademic.mockResolvedValue(LISTS);
  mockedPublished.mockResolvedValue({ posts: [post('p1', 'Smart irrigation', 'institution'), post('p2', 'Open rover', 'public')] as never, total: 2 });
});

describe('Institution dashboard sections', () => {
  it('shows courses offered by level, each with its department', async () => {
    render(<InstitutionSections />);
    const panel = await screen.findByRole('tabpanel');
    const courses = screen.getByRole('heading', { name: 'Courses offered' }).closest('section') as HTMLElement;
    expect(within(panel).getByText('B.Sc. Computer Science')).toBeInTheDocument();
    expect(within(panel).getByText('B.Com')).toBeInTheDocument();
    expect(within(panel).queryByText('M.Sc. Computer Science')).toBeNull();
    expect(within(courses).getByRole('tab', { name: /UG 2/ })).toHaveAttribute('aria-selected', 'true');

    fireEvent.click(within(courses).getByRole('tab', { name: /PG 1/ }));
    expect(within(within(courses).getByRole('tabpanel')).getByText('M.Sc. Computer Science')).toBeInTheDocument();
    fireEvent.click(within(courses).getByRole('tab', { name: /Doctorate 1/ }));
    const doctorate = within(courses).getByRole('tabpanel');
    expect(within(doctorate).getByText('Ph.D. Commerce')).toBeInTheDocument();
    expect(within(doctorate).getByText('Commerce')).toBeInTheDocument();

    // The course with no level is pointed out, not dropped silently.
    expect(within(courses).getByText(/1 course has no level yet/)).toBeInTheDocument();
    // Department cards open each department.
    expect(within(courses).getByRole('link', { name: /Computer Science/ })).toHaveAttribute('href', '/org/departments/d1');
  });

  it('shows the reported patent figures, marked as not verified', async () => {
    render(<InstitutionSections />);
    const stats = await screen.findByRole('list', { name: 'Patent statistics' });
    expect(within(stats).getByText('Patents filed').nextSibling).toHaveTextContent('642');
    expect(within(stats).getByText('Patents published').nextSibling).toHaveTextContent('503');
    expect(within(stats).getByText('Patents granted').nextSibling).toHaveTextContent('101');
    expect(screen.getByText(/not verified by I2HUB/)).toBeInTheDocument();
  });

  it('lists projects with their visibility, from the project types only', async () => {
    render(<InstitutionSections />);
    const projects = (await screen.findByRole('heading', { name: 'Projects' })).closest('section') as HTMLElement;
    await within(projects).findByText('Smart irrigation');
    expect(mockedPublished).toHaveBeenCalledWith(5, 0, ['ug_stem_project', 'pg_project', 'thesis', 'research_paper']);
    const rows = within(projects).getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent('Institution-only');
    expect(rows[1]).toHaveTextContent('Public');
    expect(within(projects).getByRole('link', { name: 'Create project' })).toHaveAttribute('href', '/create');
    expect(within(projects).getByRole('link', { name: 'Edit Smart irrigation' })).toHaveAttribute('href', '/create?draft=p1');
  });

  it('has empty states for no courses, no patents reported and no projects', async () => {
    mockedAcademic.mockResolvedValue({ departments: [], courses: [] });
    mockedPublished.mockResolvedValue({ posts: [], total: 0 });
    render(<InstitutionSections />);
    expect(await screen.findByText(/No courses yet/)).toBeInTheDocument();
    expect(await screen.findByText(/No projects yet/)).toBeInTheDocument();
    const stats = screen.getByRole('list', { name: 'Patent statistics' });
    expect(within(stats).getAllByText('0')).toHaveLength(3);
  });

  it('says so when the academic details cannot load', async () => {
    mockedAcademic.mockRejectedValue(new AcademicError('This page is for institution admins.', 403));
    render(<InstitutionSections />);
    await waitFor(() => expect(screen.getAllByRole('alert')[0]).toHaveTextContent('This page is for institution admins.'));
  });
});
