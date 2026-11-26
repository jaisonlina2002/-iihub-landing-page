import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { PROFILE_UPDATED_EVENT } from '@/features/profile/components/profileEvents';
import { getProfileSetup, getStoredResume, saveProfileStep, uploadResume } from '@/features/profile/api/profileSetup';

import { ResumeCard } from './AccountSections';

jest.mock('@/features/profile/api/profileSetup', () => ({
  RESUME_DOWNLOAD_URL: '/resume',
  getStoredResume: jest.fn(),
  uploadResume: jest.fn(),
  deleteStoredResume: jest.fn(),
  getProfileSetup: jest.fn(),
  saveProfileStep: jest.fn(),
}));

const profile = {
  username: 'asha', location: '', about: '', avatarUrl: '', coverUrl: '', personas: ['Student'],
  education: [], experience: [], skills: ['ROS2'], languages: [], linkedin: '', portfolio: '',
};
const stored = { fileName: 'cv.docx', contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', sizeBytes: 2048, uploadedAt: '2026-11-02T00:00:00Z' };
const savedProfile = {
  ...profile,
  about: 'Results-driven Data Analyst.',
  skills: ['ROS2', 'Power BI', 'SQL'],
  experience: [{ organisation: 'VDart', jobTitle: 'Associate Data Analyst Intern', start: { month: '12', year: '2025' }, end: { month: '5', year: '2026' }, current: false }],
};
const applied = {
  education: 1, experience: 3, skills: 2, languages: 0, certifications: 0, details: 1, removed: 0, corrected: 0,
  adopted: 0, preserved: { education: 0, experience: 0 },
  skipped: { skills: 0, education: 0, experience: 0, certifications: 0 },
};
const result = { education: [], experience: [], skills: [], languages: [], file: stored, profile: savedProfile, applied };
const docx = (name = 'cv.docx') => new File([new Uint8Array([0x50, 0x4b, 0x03, 0x04])], name);
const pdf = (name = 'cv.pdf') => new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])], name, { type: 'application/pdf' });

/** An upload the test finishes by hand, with access to the "bytes sent" moment. */
function pendingUpload() {
  const control: { uploaded: () => void; finish: (value: typeof result) => void; fail: (error: Error) => void } = {
    uploaded: () => undefined, finish: () => undefined, fail: () => undefined,
  };
  (uploadResume as jest.Mock).mockImplementation((_file: File, options?: { onUploaded?: () => void }) =>
    new Promise((resolve, reject) => {
      control.uploaded = () => options?.onUploaded?.();
      control.finish = resolve;
      control.fail = reject;
    }));
  return control;
}

describe('Resume card', () => {
  beforeEach(() => {
    (getStoredResume as jest.Mock).mockReset().mockResolvedValue(null);
    (uploadResume as jest.Mock).mockReset().mockResolvedValue(result);
    (getProfileSetup as jest.Mock).mockReset().mockResolvedValue(profile);
    (saveProfileStep as jest.Mock).mockReset().mockResolvedValue(profile);
  });

  it('shows uploading, then reading, then success after the profile is saved - with no review step', async () => {
    const upload = pendingUpload();
    const updated = jest.fn();
    window.addEventListener(PROFILE_UPDATED_EVENT, updated);
    render(<ResumeCard compact />);
    fireEvent.change(await screen.findByLabelText('Upload resume'), { target: { files: [pdf()] } });

    expect(await screen.findByRole('status')).toHaveTextContent('Uploading your resume...');
    await waitFor(() => expect(uploadResume).toHaveBeenCalledTimes(1));
    act(() => upload.uploaded());
    expect(screen.getByRole('status')).toHaveTextContent('Reading your resume...');
    expect(screen.getByRole('status')).toHaveTextContent('Extracting education, experience, projects and skills.');
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();

    await act(async () => upload.finish(result));
    const done = await screen.findByRole('status');
    expect(done).toHaveTextContent('Resume uploaded successfully!');
    expect(done).toHaveTextContent('Your profile has been updated.');
    expect(done).toHaveTextContent('Added 3 jobs, 1 education entry, 2 skills and 1 profile detail.');
    expect(screen.getByText('cv.docx')).toBeInTheDocument();
    expect(updated).toHaveBeenCalled();
    // The profile was saved by the server in the upload request: no review UI, no client writes.
    expect(saveProfileStep).not.toHaveBeenCalled();
    expect(screen.queryByText(/suggest/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    window.removeEventListener(PROFILE_UPDATED_EVENT, updated);
  });

  it('accepts a DOCX the same way', async () => {
    render(<ResumeCard compact />);
    fireEvent.change(await screen.findByLabelText('Upload resume'), { target: { files: [docx()] } });
    expect(await screen.findByText('Resume uploaded successfully!')).toBeInTheDocument();
    expect(uploadResume).toHaveBeenCalledTimes(1);
  });

  it('never shows success when the profile could not be saved, and retries the same file', async () => {
    (uploadResume as jest.Mock)
      .mockRejectedValueOnce(new Error('Your resume could not be saved to your profile. Please try again.'))
      .mockResolvedValueOnce(result);
    render(<ResumeCard compact />);
    const file = pdf();
    fireEvent.change(await screen.findByLabelText('Upload resume'), { target: { files: [file] } });
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be saved to your profile');
    expect(screen.queryByText('Resume uploaded successfully!')).not.toBeInTheDocument();
    // The stored file is read again: it may have been kept.
    await waitFor(() => expect(getStoredResume).toHaveBeenCalledTimes(2));

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Resume uploaded successfully!')).toBeInTheDocument();
    expect((uploadResume as jest.Mock).mock.calls[1][0]).toBe(file);
  });

  it('does not start a second upload while one is in progress', async () => {
    const upload = pendingUpload();
    render(<ResumeCard compact />);
    fireEvent.change(await screen.findByLabelText('Upload resume'), { target: { files: [docx()] } });
    const dropTarget = (await screen.findByText('Uploading your resume...', { selector: 'span' })).closest('label');
    if (!dropTarget) throw new Error('Missing upload drop target');
    await waitFor(() => expect(uploadResume).toHaveBeenCalledTimes(1));
    fireEvent.drop(dropTarget, { dataTransfer: { files: [docx('new.docx')] } });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(uploadResume).toHaveBeenCalledTimes(1);
    await act(async () => upload.finish(result));
    expect(await screen.findByText('Resume uploaded successfully!')).toBeInTheDocument();
  });

  it('can dismiss the success message', async () => {
    render(<ResumeCard compact />);
    fireEvent.change(await screen.findByLabelText('Upload resume'), { target: { files: [docx()] } });
    await screen.findByText('Resume uploaded successfully!');
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText('Resume uploaded successfully!')).not.toBeInTheDocument();
  });

  it('shows the active file with Replace and Remove, and opens the template picker from Export CV / PDF', async () => {
    (getStoredResume as jest.Mock).mockResolvedValue(stored);
    render(<ResumeCard compact fullName="Asha K" />);

    expect(await screen.findByText('cv.docx')).toBeInTheDocument();
    expect(screen.getByText(/Active Profile/)).toBeInTheDocument();

    const exportButton = screen.getByRole('button', { name: /Export CV \/ PDF/ });
    await waitFor(() => expect(exportButton).toBeEnabled());
    fireEvent.click(exportButton);
    expect(await screen.findByRole('dialog', { name: 'Export profile as PDF' })).toBeInTheDocument();
  });

  it('enables Export CV / PDF without a stored resume when the profile has content', async () => {
    render(<ResumeCard compact fullName="Asha K" />);
    const exportButton = await screen.findByRole('button', { name: /Export CV \/ PDF/ });
    await waitFor(() => expect(exportButton).toBeEnabled());
    fireEvent.click(exportButton);
    expect(await screen.findByRole('dialog', { name: 'Export profile as PDF' })).toBeInTheDocument();
  });

  it('enables Export CV / PDF right after an upload fills an empty profile', async () => {
    (getProfileSetup as jest.Mock).mockResolvedValue({ ...profile, skills: [] });
    render(<ResumeCard compact />);
    const exportButton = await screen.findByRole('button', { name: /Export CV \/ PDF/ });
    await waitFor(() => expect(exportButton).toBeDisabled());
    (getProfileSetup as jest.Mock).mockResolvedValue(savedProfile);
    fireEvent.change(screen.getByLabelText('Upload resume'), { target: { files: [docx()] } });
    await screen.findByText('Resume uploaded successfully!');
    await waitFor(() => expect(exportButton).toBeEnabled());
  });

  it('explains why Export CV / PDF is unavailable for an empty profile', async () => {
    (getProfileSetup as jest.Mock).mockResolvedValue({ ...profile, skills: [] });
    render(<ResumeCard compact />);
    const exportButton = await screen.findByRole('button', { name: /Export CV \/ PDF/ });
    await waitFor(() => expect(exportButton).toBeDisabled());
    expect(exportButton).toHaveTextContent('Add experience, education, skills or About first');
  });

  it('says so when the profile cannot be read for export, and retries on click', async () => {
    (getProfileSetup as jest.Mock).mockRejectedValueOnce(new Error('unavailable')).mockRejectedValueOnce(new Error('unavailable'));
    render(<ResumeCard compact />);
    const exportButton = await screen.findByRole('button', { name: /Export CV \/ PDF/ });
    await waitFor(() => expect(exportButton).toBeEnabled());
    fireEvent.click(exportButton);
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load your profile to export it');
    fireEvent.click(exportButton);
    expect(await screen.findByRole('dialog', { name: 'Export profile as PDF' })).toBeInTheDocument();
  });

  it('reads the profile again after it is updated elsewhere', async () => {
    render(<ResumeCard compact />);
    await waitFor(() => expect(getProfileSetup).toHaveBeenCalledTimes(1));
    window.dispatchEvent(new Event(PROFILE_UPDATED_EVENT));
    await waitFor(() => expect(getProfileSetup).toHaveBeenCalledTimes(2));
  });

  it('shows a saved-resume load failure instead of silently reporting no resume', async () => {
    (getStoredResume as jest.Mock).mockRejectedValueOnce(new Error('unavailable'));
    render(<ResumeCard compact />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load your saved resume');
  });

  it.each(['cv.txt', 'cv.png', 'cv.jpg', 'cv.jpeg'])('rejects %s without uploading, and offers no retry', async (name) => {
    render(<ResumeCard compact />);
    fireEvent.change(await screen.findByLabelText('Upload resume'), { target: { files: [new File(['content'], name)] } });
    expect(await screen.findByRole('alert')).toHaveTextContent('Upload a PDF or Word');
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
    expect(uploadResume).not.toHaveBeenCalled();
  });

  it('rejects a file over 5 MB without uploading', async () => {
    render(<ResumeCard compact />);
    const big = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'cv.pdf', { type: 'application/pdf' });
    fireEvent.change(await screen.findByLabelText('Upload resume'), { target: { files: [big] } });
    expect(await screen.findByRole('alert')).toHaveTextContent('larger than 5 MB');
    expect(uploadResume).not.toHaveBeenCalled();
  });

  it('rejects mismatched file contents without uploading', async () => {
    render(<ResumeCard compact />);
    fireEvent.change(await screen.findByLabelText('Upload resume'), { target: { files: [new File(['not a document'], 'cv.docx')] } });
    expect(await screen.findByRole('alert')).toHaveTextContent('file content does not match');
    expect(uploadResume).not.toHaveBeenCalled();
  });
});
