import { fireEvent, render, screen, waitFor } from '@testing-library/react';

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
const stored = { fileName: 'cv.pdf', contentType: 'application/pdf', sizeBytes: 2048, uploadedAt: '2026-11-02T00:00:00Z' };
const parsed = {
  location: 'Chennai',
  education: [{ institution: 'IIT Madras', level: 'bachelor', degree: 'B.Tech', startYear: 2022, endYear: 2026 }],
  experience: [{ organisation: 'Acme Labs', title: 'Intern', startYear: 2025 }],
  skills: ['ROS2', 'Python'],
  languages: [],
};

describe('Resume card', () => {
  beforeEach(() => {
    (getStoredResume as jest.Mock).mockReset().mockResolvedValue(null);
    (uploadResume as jest.Mock).mockReset().mockResolvedValue({ ...parsed, file: stored });
    (getProfileSetup as jest.Mock).mockReset().mockResolvedValue(profile);
    (saveProfileStep as jest.Mock).mockReset().mockResolvedValue(profile);
  });

  it('saves the file, then replaces the resume-derived parts of the profile and says what it added', async () => {
    const updated = jest.fn();
    window.addEventListener(PROFILE_UPDATED_EVENT, updated);
    render(<ResumeCard compact />);
    const input = await screen.findByLabelText('Upload resume');

    fireEvent.change(input, { target: { files: [new File(['x'], 'cv.pdf', { type: 'application/pdf' })] } });

    expect(await screen.findByRole('status')).toHaveTextContent('1 education entry, 1 job, 2 skills, 1 profile detail');
    expect(await screen.findByText('cv.pdf')).toBeInTheDocument();

    const steps = (saveProfileStep as jest.Mock).mock.calls.map(([step]) => step);
    expect(steps).toEqual([1, 2, 3]);
    // The skills are exactly what the resume lists, with no repeats.
    expect((saveProfileStep as jest.Mock).mock.calls[2][1].skills).toEqual(['ROS2', 'Python']);
    expect(updated).toHaveBeenCalled();
    window.removeEventListener(PROFILE_UPDATED_EVENT, updated);
  });

  it('clears the old resume lists when the new resume lists nothing', async () => {
    (uploadResume as jest.Mock).mockResolvedValue({ education: [], experience: [], skills: [], languages: [], file: stored });
    render(<ResumeCard compact />);
    const input = await screen.findByLabelText('Upload resume');
    fireEvent.change(input, { target: { files: [new File(['x'], 'cv.pdf')] } });

    expect(await screen.findByRole('status')).toHaveTextContent('Resume saved. Your profile now matches what it lists.');
    const calls = (saveProfileStep as jest.Mock).mock.calls;
    expect(calls.find(([step]) => step === 3)?.[1].skills).toEqual([]);
  });

  it('keeps the saved file and tells the person which part could not be added', async () => {
    (saveProfileStep as jest.Mock).mockImplementation((step: number) => (step === 2 ? Promise.reject(new Error('no')) : Promise.resolve(profile)));
    render(<ResumeCard compact />);
    const input = await screen.findByLabelText('Upload resume');
    fireEvent.change(input, { target: { files: [new File(['x'], 'cv.pdf')] } });

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('education and work could not be added'));
    expect(screen.getByText('cv.pdf')).toBeInTheDocument();
  });

  it('shows the active file with Replace and Remove, and opens the template picker from Export CV / PDF', async () => {
    (getStoredResume as jest.Mock).mockResolvedValue(stored);
    render(<ResumeCard compact fullName="Asha K" />);

    expect(await screen.findByText('cv.pdf')).toBeInTheDocument();
    expect(screen.getByText(/328 B • Active Profile|2.0 KB • Active Profile|Active Profile/)).toBeInTheDocument();

    const exportButton = screen.getByRole('button', { name: /Export CV \/ PDF/ });
    expect(exportButton).toBeEnabled();
    fireEvent.click(exportButton);
    expect(await screen.findByRole('dialog', { name: 'Export profile as PDF' })).toBeInTheDocument();
  });
});
