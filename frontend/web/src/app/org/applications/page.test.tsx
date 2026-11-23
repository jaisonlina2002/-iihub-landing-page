import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { OrgSessionContext } from '@/features/organization/components/org-session';
import OrgApplicationsPage from './page';
import {
  ApplicationsError,
  listReceivedApplications,
  setApplicationStatus,
  type ReceivedApplication,
} from '@/features/post/api/applications';

jest.mock('next/navigation', () => ({
  usePathname: () => '/org/applications',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));

jest.mock('@/features/post/api/applications', () => {
  const actual = jest.requireActual('@/features/post/api/applications');
  return {
    ...actual,
    listReceivedApplications: jest.fn(),
    setApplicationStatus: jest.fn(),
  };
});

const mockedList = listReceivedApplications as jest.MockedFunction<typeof listReceivedApplications>;
const mockedDecide = setApplicationStatus as jest.MockedFunction<typeof setApplicationStatus>;

const application = (over: Partial<ReceivedApplication> = {}): ReceivedApplication => ({
  id: 'app-1',
  postId: 'post-1',
  postTitle: 'Embedded Systems Intern',
  postType: 'internship_opening',
  applicantName: 'Asha Rao',
  applicantUsername: 'asha',
  note: 'I build reliable firmware.',
  status: 'submitted',
  appliedAt: '2026-11-05T10:00:00.000Z',
  updatedAt: '2026-11-05T10:00:00.000Z',
  hasResume: true,
  ...over,
});

/** The component re-lists after each decision, so the mock stores state like a real API. */
let current: ReceivedApplication[];

beforeEach(() => {
  jest.clearAllMocks();
  current = [application()];
  mockedList.mockImplementation(async () => ({ applications: current.map((row) => ({ ...row })) }));
  mockedDecide.mockImplementation(async (_id: string, status: 'shortlisted' | 'rejected') => {
    current = current.map((row) => ({ ...row, status }));
    return { id: _id, status };
  });
});

const renderPage = (kind: 'organization' | 'institution' = 'organization') =>
  render(
    <OrgSessionContext.Provider value={{ status: 'ready', kind }}>
      <OrgApplicationsPage />
    </OrgSessionContext.Provider>,
  );

describe('Applications (organisation / institution)', () => {
  it('lists applications grouped by post, with name, note and resume link', async () => {
    renderPage('organization');

    const section = await screen.findByRole('region', { name: 'Embedded Systems Intern' });
    expect(screen.getByText('Asha Rao')).toBeInTheDocument();
    expect(screen.getByText('I build reliable firmware.')).toBeInTheDocument();
    const resume = screen.getByRole('link', { name: 'View resume' });
    expect(resume).toHaveAttribute('href', expect.stringContaining('/api/applications/app-1/resume'));
    expect(within(section).getByText('1 application')).toBeInTheDocument();
  });

  it('shortlists and rejects through the API', async () => {
    renderPage('organization');

    fireEvent.click(await screen.findByRole('button', { name: 'Shortlist' }));
    await waitFor(() => expect(mockedDecide).toHaveBeenCalledWith('app-1', 'shortlisted'));
    // The row reflects the decision once the list refetches.
    expect(await screen.findByText('Shortlisted')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    await waitFor(() => expect(mockedDecide).toHaveBeenCalledWith('app-1', 'rejected'));
    expect(await screen.findByText('Not this time')).toBeInTheDocument();
  });

  it('names the applicant when the resume is missing', async () => {
    mockedList.mockResolvedValue({ applications: [application({ hasResume: false })] });
    renderPage('organization');

    expect(await screen.findByText('Resume removed by the applicant')).toBeInTheDocument();
  });

  it('names an empty inbox honestly', async () => {
    mockedList.mockResolvedValue({ applications: [] });
    renderPage('institution');

    expect(await screen.findByText('No applications yet.')).toBeInTheDocument();
  });

  it('shows a load failure with a retry that works', async () => {
    mockedList.mockRejectedValueOnce(new ApplicationsError('Cannot reach the server. Check your connection.'));
    renderPage('organization');

    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot reach the server');
    mockedList.mockResolvedValueOnce({ applications: [] });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No applications yet.')).toBeInTheDocument();
  });
});
