import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import MyApplicationsPage from './page';
import {
  ApplicationsError,
  listReceivedApplications,
  listSentApplications,
  withdrawApplication,
  type SentApplication,
} from '@/features/post/api/applications';

let path = '/applications';
jest.mock('next/navigation', () => ({
  usePathname: () => path,
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));

jest.mock('@/features/post/api/applications', () => {
  const actual = jest.requireActual('@/features/post/api/applications');
  return {
    ...actual,
    listSentApplications: jest.fn(),
    listReceivedApplications: jest.fn(),
    withdrawApplication: jest.fn(),
  };
});

jest.mock('@/features/profile/api/profileSetup', () => {
  const actual = jest.requireActual('@/features/profile/api/profileSetup');
  return { ...actual, getStoredResume: jest.fn() };
});

jest.mock('@/features/identity/api/account', () => ({
  ...jest.requireActual('@/features/identity/api/account'),
  getAccountDetails: jest.fn(async () => null),
}));

const mockedList = listSentApplications as jest.MockedFunction<typeof listSentApplications>;
const mockedReceived = listReceivedApplications as jest.MockedFunction<typeof listReceivedApplications>;
const mockedWithdraw = withdrawApplication as jest.MockedFunction<typeof withdrawApplication>;

const application = (over: Partial<SentApplication> = {}): SentApplication => ({
  id: 'app-1',
  postId: 'post-1',
  title: 'Embedded Systems Intern',
  summary: 'Build embedded systems with a real team.',
  postType: 'internship_opening',
  ownerKind: 'organization',
  ownerName: 'Acme Labs',
  note: 'I would love this.',
  status: 'submitted',
  appliedAt: '2026-11-05T10:00:00.000Z',
  updatedAt: '2026-11-05T10:00:00.000Z',
  ...over,
});

beforeEach(() => {
  path = '/applications';
  jest.clearAllMocks();
  mockedList.mockResolvedValue({ applications: [application()] });
  mockedReceived.mockResolvedValue({ applications: [] });
});

describe('Application', () => {
  it('lists the applications with status and owner', async () => {
    render(<MyApplicationsPage />);

    const link = await screen.findByRole('link', { name: 'Embedded Systems Intern' });
    expect(link).toHaveAttribute('href', '/post/post-1');
    expect(screen.getByText(/Acme Labs/)).toBeInTheDocument();
    expect(screen.getByText('Submitted')).toBeInTheDocument();
    expect(screen.getByText('I would love this.')).toBeInTheDocument();
  });

  it('withdraws only after a two-step confirm', async () => {
    mockedWithdraw.mockResolvedValue({ id: 'app-1', status: 'withdrawn' });
    render(<MyApplicationsPage />);

    fireEvent.click(await screen.findByRole('button', { name: 'Withdraw' }));
    expect(mockedWithdraw).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Confirm withdraw' }));
    await waitFor(() => expect(mockedWithdraw).toHaveBeenCalledWith('app-1'));
  });

  it('offers no withdraw button for a rejected application', async () => {
    mockedList.mockResolvedValue({
      applications: [application({ status: 'rejected' })],
    });
    render(<MyApplicationsPage />);

    expect(await screen.findByText('Not this time')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Withdraw' })).toBeNull();
  });

  it('names an empty list honestly', async () => {
    mockedList.mockResolvedValue({ applications: [] });
    render(<MyApplicationsPage />);

    expect(await screen.findByText(/Nothing yet/)).toBeInTheDocument();
  });

  it('shows a load failure with a retry that works', async () => {
    mockedList.mockRejectedValueOnce(new ApplicationsError('Cannot reach the server. Check your connection.'));
    render(<MyApplicationsPage />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot reach the server');
    mockedList.mockResolvedValueOnce({ applications: [] });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/Nothing yet/)).toBeInTheDocument();
  });

  it('shows incoming applications with full detail in My Post Apply', async () => {
    mockedReceived.mockResolvedValue({
      applications: [
        {
          id: 'received-1',
          postId: 'post-2',
          postTitle: 'Junior Robotics Engineer',
          postSummary: 'Help us build robots.',
          postType: 'job_opening',
          applicantName: 'Asha Rao',
          applicantUsername: 'asha.rao',
          applicantAvatarUrl: null,
          applicantSummary: 'Robotics student.',
          note: 'I have worked with ROS2.',
          status: 'submitted',
          appliedAt: '2026-11-20T10:00:00.000Z',
          updatedAt: '2026-11-20T10:00:00.000Z',
          hasResume: false,
        },
      ],
    });
    render(<MyApplicationsPage />);
    await screen.findByRole('link', { name: 'Embedded Systems Intern' });
    fireEvent.click(screen.getByRole('tab', { name: /My Post Apply/ }));

    expect(await screen.findByRole('link', { name: 'Asha Rao' })).toHaveAttribute('href', '/profile/asha.rao');
    expect(screen.getByText('Robotics student.')).toBeInTheDocument();
    expect(screen.getByText(/I have worked with ROS2/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Junior Robotics Engineer' })).toHaveAttribute('href', '/post/post-2');
    expect(screen.getByText('Submitted')).toBeInTheDocument();
  });
});
