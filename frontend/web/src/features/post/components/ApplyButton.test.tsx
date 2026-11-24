import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import ApplyButton from './ApplyButton';
import {
  ApplicationsError,
  applicationState,
  createApplication,
} from '@/features/post/api/applications';
import { getStoredResume } from '@/features/profile/api/profileSetup';

jest.mock('@/features/post/api/applications', () => {
  const actual = jest.requireActual('@/features/post/api/applications');
  return {
    ...actual,
    applicationState: jest.fn(),
    createApplication: jest.fn(),
  };
});

jest.mock('@/features/profile/api/profileSetup', () => {
  const actual = jest.requireActual('@/features/profile/api/profileSetup');
  return {
    ...actual,
    getStoredResume: jest.fn(),
  };
});

const mockedState = applicationState as jest.MockedFunction<typeof applicationState>;
const mockedCreate = createApplication as jest.MockedFunction<typeof createApplication>;
const mockedResume = getStoredResume as jest.MockedFunction<typeof getStoredResume>;

const entityPost = { id: 'post-1', accountType: 'organization' };
const individualPost = { id: 'post-2', accountType: 'individual' };

beforeEach(() => {
  jest.clearAllMocks();
  mockedState.mockResolvedValue({ applicable: true, applied: false, status: null, closed: false, hasResume: true });
  mockedResume.mockResolvedValue({
    fileName: 'asha.pdf',
    contentType: 'application/pdf',
    sizeBytes: 1024 * 1024,
    uploadedAt: '2026-10-01T00:00:00.000Z',
  });
});

describe('ApplyButton', () => {
  it('renders nothing for an individual post', async () => {
    render(<ApplyButton post={individualPost} />);

    // A beat for the state effect to run; it must never run here at all.
    await waitFor(() => expect(mockedState).not.toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: 'Apply now' })).not.toBeInTheDocument();
  });

  it('renders nothing when the server says this viewer cannot apply', async () => {
    mockedState.mockResolvedValue({ applicable: false, applied: false, status: null, closed: false, hasResume: true });
    render(<ApplyButton post={entityPost} />);

    await waitFor(() => expect(mockedState).toHaveBeenCalledWith('post-1'));
    expect(screen.queryByRole('button', { name: 'Apply now' })).not.toBeInTheDocument();
  });

  it('shows the button, opens the dialog with the resume, and applies', async () => {
    mockedCreate.mockResolvedValue({ status: 'submitted' });
    render(<ApplyButton post={entityPost} />);

    const apply = await screen.findByRole('button', { name: 'Apply now' });
    fireEvent.click(apply);

    expect(await screen.findByRole('dialog', { name: 'Apply to this post' })).toBeInTheDocument();
    expect(await screen.findByText('asha.pdf')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/note for the organisation/i), { target: { value: 'Happy to intern.' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Apply now' })[1]);

    await waitFor(() => expect(mockedCreate).toHaveBeenCalledWith('post-1', 'Happy to intern.'));
    expect(await screen.findByText('Application submitted')).toBeInTheDocument();
  });

  it('refuses to submit without a resume on the profile', async () => {
    mockedResume.mockResolvedValue(null);
    render(<ApplyButton post={entityPost} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Apply now' }));

    expect(await screen.findByText('You have no resume on your profile.')).toBeInTheDocument();
    expect(mockedCreate).not.toHaveBeenCalled();
  });

  it('shows the server’s message when the application is refused', async () => {
    mockedCreate.mockRejectedValue(new ApplicationsError('You have already applied to this post.', 409));
    render(<ApplyButton post={entityPost} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Apply now' }));
    // The dialog only submits once the resume has loaded.
    await screen.findByText('asha.pdf');

    fireEvent.click(screen.getAllByRole('button', { name: 'Apply now' })[1]);

    expect(await screen.findByRole('alert')).toHaveTextContent('You have already applied to this post.');
  });

  it('shows the applied pill with the status', async () => {
    mockedState.mockResolvedValue({ applicable: true, applied: true, status: 'shortlisted', closed: false, hasResume: true });
    render(<ApplyButton post={entityPost} />);

    expect(await screen.findByText('Shortlisted')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Apply now' })).not.toBeInTheDocument();
  });

  it('shows applications closed once applyBy passes', async () => {
    mockedState.mockResolvedValue({ applicable: true, applied: false, status: null, closed: true, hasResume: true });
    render(<ApplyButton post={entityPost} />);

    expect(await screen.findByText('Applications closed')).toBeInTheDocument();
  });
});
