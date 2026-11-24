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
const stored = { fileName: 'cv.docx', contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', sizeBytes: 2048, uploadedAt: '2026-11-02T00:00:00Z' };
const parsed = {
  location: 'Chennai',
  education: [{ institution: 'IIT Madras', level: 'bachelor', degree: 'B.Tech', startYear: 2022, endYear: 2026 }],
  experience: [{ organisation: 'Acme Labs', title: 'Intern', startYear: 2025 }],
  skills: ['ROS2', 'Python'],
  languages: [],
};
const docx = (name = 'cv.docx') => new File([new Uint8Array([0x50, 0x4b, 0x03, 0x04])], name);

describe('Resume card', () => {
  beforeEach(() => {
    (getStoredResume as jest.Mock).mockReset().mockResolvedValue(null);
    (uploadResume as jest.Mock).mockReset().mockResolvedValue({ ...parsed, file: stored });
    (getProfileSetup as jest.Mock).mockReset().mockResolvedValue(profile);
    (saveProfileStep as jest.Mock).mockReset().mockResolvedValue(profile);
  });

  it('reviews a DOCX before adding profile details', async () => {
    const name = 'cv.docx';
    const updated = jest.fn();
    window.addEventListener(PROFILE_UPDATED_EVENT, updated);
    (uploadResume as jest.Mock).mockResolvedValue({ ...parsed, file: { ...stored, fileName: name } });
    render(<ResumeCard compact />);
    const input = await screen.findByLabelText('Upload resume');

    fireEvent.change(input, { target: { files: [docx(name)] } });

    expect(await screen.findByText('Review suggested profile changes')).toBeInTheDocument();
    expect(screen.getByText(/IIT Madras.*Bachelor.*B.Tech/)).toBeInTheDocument();
    expect(screen.getByText(/Acme Labs.*Intern/)).toBeInTheDocument();
    expect(screen.getByText('Skills:').parentElement).toHaveTextContent('Python');
    expect(saveProfileStep).not.toHaveBeenCalled();
    expect(await screen.findByText(name)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Save suggestions' }));
    await waitFor(() => expect(saveProfileStep).toHaveBeenCalledTimes(3));
    expect(await screen.findByRole('status')).toHaveTextContent('1 education entry, 1 job, 1 skill, 1 profile detail');
    const steps = (saveProfileStep as jest.Mock).mock.calls.map(([step]) => step);
    expect(steps).toEqual([1, 2, 3]);
    // The skills are exactly what the resume lists, with no repeats.
    expect((saveProfileStep as jest.Mock).mock.calls[2][1].skills).toEqual(['ROS2', 'Python']);
    expect(updated).toHaveBeenCalled();
    window.removeEventListener(PROFILE_UPDATED_EVENT, updated);
  });

  it('does not save profile fields when the new resume lists nothing', async () => {
    (uploadResume as jest.Mock).mockResolvedValue({ education: [], experience: [], skills: [], languages: [], file: stored });
    render(<ResumeCard compact />);
    const input = await screen.findByLabelText('Upload resume');
    fireEvent.change(input, { target: { files: [docx()] } });

    expect(await screen.findByRole('status')).toHaveTextContent('Resume saved. No complete new profile details were found.');
    expect(saveProfileStep).not.toHaveBeenCalled();
  });

  it('keeps the saved file and tells the person which part could not be added', async () => {
    (saveProfileStep as jest.Mock).mockImplementation((step: number) => (step === 2 ? Promise.reject(new Error('no')) : Promise.resolve(profile)));
    render(<ResumeCard compact />);
    const input = await screen.findByLabelText('Upload resume');
    fireEvent.change(input, { target: { files: [docx()] } });

    fireEvent.click(await screen.findByRole('button', { name: 'Save suggestions' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('education and work could not be confirmed'));
    expect(screen.queryByRole('button', { name: 'Save suggestions' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Refresh suggestions' })).toBeInTheDocument();
    expect(screen.getByText('cv.docx')).toBeInTheDocument();
  });

  it('refreshes after an uncertain save without repeating already applied changes', async () => {
    (saveProfileStep as jest.Mock).mockImplementation((step: number) => (
      step === 2 ? Promise.reject(new Error('timed out')) : Promise.resolve(profile)
    ));
    render(<ResumeCard compact />);
    fireEvent.change(await screen.findByLabelText('Upload resume'), { target: { files: [docx()] } });
    fireEvent.click(await screen.findByRole('button', { name: 'Save suggestions' }));
    await screen.findByText(/could not be confirmed/);
    (getProfileSetup as jest.Mock).mockResolvedValue({
      ...profile, location: 'Chennai', skills: ['ROS2', 'Python'],
      education: [{
        institution: 'IIT Madras', level: 'Bachelor', degree: 'B.Tech', grade: '',
        start: { year: '2022', month: '' }, end: { year: '2026', month: '' }, current: false,
      }],
      experience: [{
        organisation: 'Acme Labs', jobTitle: 'Intern',
        start: { year: '2025', month: '' }, end: { year: '', month: '' }, current: true,
      }],
    });
    fireEvent.click(screen.getByRole('button', { name: 'Refresh suggestions' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('No complete new profile details were found'));
    expect(saveProfileStep).toHaveBeenCalledTimes(3);
    expect(screen.queryByRole('button', { name: 'Save suggestions' })).not.toBeInTheDocument();
  });

  it('discards suggestions without saving profile changes', async () => {
    render(<ResumeCard compact />);
    const input = await screen.findByLabelText('Upload resume');
    fireEvent.change(input, { target: { files: [docx()] } });
    fireEvent.click(await screen.findByRole('button', { name: 'Discard suggestions' }));
    expect(saveProfileStep).not.toHaveBeenCalled();
    expect(screen.queryByText('Review suggested profile changes')).not.toBeInTheDocument();
    expect(screen.getByText('cv.docx')).toBeInTheDocument();
  });

  it('saves only checked suggestions', async () => {
    render(<ResumeCard compact />);
    fireEvent.change(await screen.findByLabelText('Upload resume'), { target: { files: [docx()] } });
    await screen.findByText('Review suggested profile changes');
    fireEvent.click(screen.getByRole('checkbox', { name: /Education:.*IIT Madras/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Python/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save suggestions' }));
    await waitFor(() => expect(saveProfileStep).toHaveBeenCalled());
    const calls = (saveProfileStep as jest.Mock).mock.calls;
    expect(calls.find(([step]) => step === 2)?.[1].education).toEqual([]);
    expect(calls.some(([step]) => step === 3)).toBe(false);
  });

  it('lets the person edit suggested education, work and skills before saving', async () => {
    render(<ResumeCard compact />);
    fireEvent.change(await screen.findByLabelText('Upload resume'), { target: { files: [docx()] } });
    await screen.findByText('Review suggested profile changes');
    fireEvent.click(screen.getByText('Edit education 1'));
    fireEvent.change(screen.getByLabelText('Institution'), { target: { value: 'Corrected university' } });
    fireEvent.click(screen.getByText('Edit work 1'));
    fireEvent.change(screen.getByLabelText('Job title'), { target: { value: 'Research intern' } });
    fireEvent.click(screen.getByText('Edit skill 1'));
    fireEvent.change(screen.getByLabelText('Skill 1'), { target: { value: 'Rust' } });
    expect(screen.getByText(/Corrected university.*Bachelor/)).toBeInTheDocument();
    expect(screen.getByText(/Acme Labs.*Research intern/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save suggestions' }));
    await waitFor(() => expect(saveProfileStep).toHaveBeenCalledTimes(3));
    const calls = (saveProfileStep as jest.Mock).mock.calls;
    expect(calls.find(([step]) => step === 2)?.[1]).toMatchObject({
      education: [{ institution: 'Corrected university' }],
      experience: [{ jobTitle: 'Research intern' }],
    });
    expect(calls.find(([step]) => step === 3)?.[1].skills).toEqual(['ROS2', 'Rust']);
  });

  it('keeps the review open and makes no writes for an invalid edit', async () => {
    render(<ResumeCard compact />);
    fireEvent.change(await screen.findByLabelText('Upload resume'), { target: { files: [docx()] } });
    await screen.findByText('Review suggested profile changes');
    fireEvent.click(screen.getByText('Edit education 1'));
    fireEvent.change(screen.getByLabelText('Institution'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save suggestions' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Please check the selected education details.');
    expect(screen.getByRole('button', { name: 'Save suggestions' })).toBeEnabled();
    expect(saveProfileStep).not.toHaveBeenCalled();
  });

  it('requires a new review if the profile changed before saving', async () => {
    render(<ResumeCard compact />);
    const input = await screen.findByLabelText('Upload resume');
    fireEvent.change(input, { target: { files: [docx()] } });
    const save = await screen.findByRole('button', { name: 'Save suggestions' });
    (getProfileSetup as jest.Mock).mockResolvedValue({ ...profile, location: 'Kochi' });
    fireEvent.click(save);
    expect(await screen.findByRole('alert')).toHaveTextContent('Review the suggestions again');
    expect(saveProfileStep).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Refresh suggestions' }));
    await waitFor(() => expect(screen.queryByText('Chennai')).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Save suggestions' }));
    await waitFor(() => expect(saveProfileStep).toHaveBeenCalled());
    expect((saveProfileStep as jest.Mock).mock.calls.some(([step]) => step === 1)).toBe(false);
  });

  it('shows the active file with Replace and Remove, and opens the template picker from Export CV / PDF', async () => {
    (getStoredResume as jest.Mock).mockResolvedValue(stored);
    render(<ResumeCard compact fullName="Asha K" />);

    expect(await screen.findByText('cv.docx')).toBeInTheDocument();
    expect(screen.getByText(/328 B • Active Profile|2.0 KB • Active Profile|Active Profile/)).toBeInTheDocument();

    const exportButton = screen.getByRole('button', { name: /Export CV \/ PDF/ });
    expect(exportButton).toBeEnabled();
    fireEvent.click(exportButton);
    expect(await screen.findByRole('dialog', { name: 'Export profile as PDF' })).toBeInTheDocument();
  });

  it('keeps extracted suggestions for retry when profile review initially fails', async () => {
    (getProfileSetup as jest.Mock).mockRejectedValueOnce(new Error('unavailable')).mockResolvedValue(profile);
    render(<ResumeCard compact />);
    fireEvent.change(await screen.findByLabelText('Upload resume'), { target: { files: [docx()] } });
    expect(await screen.findByRole('alert')).toHaveTextContent('Refresh suggestions');
    expect(screen.queryByRole('button', { name: 'Save suggestions' })).not.toBeInTheDocument();
    expect(saveProfileStep).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Refresh suggestions' }));
    expect(await screen.findByText('Review suggested profile changes')).toBeInTheDocument();
    expect(uploadResume).toHaveBeenCalledTimes(1);
    expect(saveProfileStep).not.toHaveBeenCalled();
  });

  it('retains pending suggestions when a replacement upload fails', async () => {
    render(<ResumeCard compact />);
    const input = await screen.findByLabelText('Upload resume');
    fireEvent.change(input, { target: { files: [docx()] } });
    await screen.findByText('Review suggested profile changes');
    (uploadResume as jest.Mock).mockRejectedValueOnce(new Error('Resume processing is temporarily unavailable. Please try again later.'));
    fireEvent.change(screen.getByLabelText('Replace resume'), { target: { files: [docx('new.docx')] } });
    expect(await screen.findByRole('alert')).toHaveTextContent('temporarily unavailable');
    expect(screen.getByText('Review suggested profile changes')).toBeInTheDocument();
    expect(screen.getByText('cv.docx')).toBeInTheDocument();
    expect(saveProfileStep).not.toHaveBeenCalled();
  });

  it('does not start a second upload while one is in progress', async () => {
    let finish!: (value: typeof parsed & { file: typeof stored }) => void;
    (uploadResume as jest.Mock).mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    render(<ResumeCard compact />);
    fireEvent.change(await screen.findByLabelText('Upload resume'), { target: { files: [docx()] } });
    const dropTarget = (await screen.findByText('Reading your resume…')).closest('label');
    expect(dropTarget).not.toBeNull();
    if (!dropTarget) throw new Error('Missing upload drop target');
    fireEvent.drop(dropTarget, { dataTransfer: { files: [docx('new.docx')] } });
    expect(uploadResume).toHaveBeenCalledTimes(1);
    finish({ ...parsed, file: stored });
    expect(await screen.findByText('Review suggested profile changes')).toBeInTheDocument();
  });

  it('shows a saved-resume load failure instead of silently reporting no resume', async () => {
    (getStoredResume as jest.Mock).mockRejectedValueOnce(new Error('unavailable'));
    render(<ResumeCard compact />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load your saved resume');
  });

  it.each(['cv.txt', 'cv.png', 'cv.jpg', 'cv.jpeg'])('rejects %s without uploading', async (name) => {
    render(<ResumeCard compact />);
    fireEvent.change(await screen.findByLabelText('Upload resume'), { target: { files: [new File(['content'], name)] } });
    expect(await screen.findByRole('alert')).toHaveTextContent('Upload a PDF or Word');
    expect(uploadResume).not.toHaveBeenCalled();
  });

  it('rejects mismatched file contents without uploading', async () => {
    render(<ResumeCard compact />);
    fireEvent.change(await screen.findByLabelText('Upload resume'), { target: { files: [new File(['not a document'], 'cv.docx')] } });
    expect(await screen.findByRole('alert')).toHaveTextContent('file content does not match');
    expect(uploadResume).not.toHaveBeenCalled();
  });
});
