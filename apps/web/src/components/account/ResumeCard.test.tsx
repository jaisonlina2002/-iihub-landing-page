import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { PROFILE_UPDATED_EVENT } from '@/components/app/profileEvents';
import { getProfileSetup, getStoredResume, saveProfileStep, uploadResume } from '@/lib/api/profileSetup';

import { ResumeCard } from './AccountSections';

jest.mock('@/lib/api/profileSetup', () => ({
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

  it('saves the file, then fills only the empty parts of the profile and says what it added', async () => {
    const updated = jest.fn();
    window.addEventListener(PROFILE_UPDATED_EVENT, updated);
    render(<ResumeCard compact />);
    const input = await screen.findByLabelText('Upload resume');

    fireEvent.change(input, { target: { files: [new File(['x'], 'cv.pdf', { type: 'application/pdf' })] } });

    expect(await screen.findByRole('status')).toHaveTextContent('1 education entry, 1 job, 1 skill, 1 profile detail');
    expect(await screen.findByText('cv.pdf')).toBeInTheDocument();

    const steps = (saveProfileStep as jest.Mock).mock.calls.map(([step]) => step);
    expect(steps).toEqual([1, 2, 3]);
    // The skill that was already there is kept, the new one is added after it.
    expect((saveProfileStep as jest.Mock).mock.calls[2][1].skills).toEqual(['ROS2', 'Python']);
    expect(updated).toHaveBeenCalled();
    window.removeEventListener(PROFILE_UPDATED_EVENT, updated);
  });

  it('leaves the profile alone when the resume has nothing new', async () => {
    (uploadResume as jest.Mock).mockResolvedValue({ education: [], experience: [], skills: ['ROS2'], languages: [], file: stored });
    render(<ResumeCard compact />);
    const input = await screen.findByLabelText('Upload resume');
    fireEvent.change(input, { target: { files: [new File(['x'], 'cv.pdf')] } });

    expect(await screen.findByRole('status')).toHaveTextContent('Resume saved. Your profile already has everything it lists.');
    expect(saveProfileStep).not.toHaveBeenCalled();
  });

  it('keeps the saved file and tells the person which part could not be added', async () => {
    (saveProfileStep as jest.Mock).mockImplementation((step: number) => (step === 2 ? Promise.reject(new Error('no')) : Promise.resolve(profile)));
    render(<ResumeCard compact />);
    const input = await screen.findByLabelText('Upload resume');
    fireEvent.change(input, { target: { files: [new File(['x'], 'cv.pdf')] } });

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('education and work could not be added'));
    expect(screen.getByText('cv.pdf')).toBeInTheDocument();
  });
});
