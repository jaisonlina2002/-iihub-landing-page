import { fireEvent, render, screen } from '@testing-library/react';

import { getProfileSetup, getStoredResume } from '@/features/profile/api/profileSetup';
import { emptyEducation, emptyExperience } from '@/features/profile/entries';
import ProfileSetupPage from './page';

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn(), replace: jest.fn() }) }));
jest.mock('@/features/profile/api/profileSetup', () => ({
  getProfileSetup: jest.fn(),
  getStoredResume: jest.fn(),
  getResumeReview: jest.fn().mockResolvedValue({
    education: [], experience: [], fields: [], skipped: [],
    truncated: { education: false, experience: false, fields: false },
  }),
  applyResumeReview: jest.fn(),
  checkUsername: jest.fn(),
  uploadResume: jest.fn(),
  deleteStoredResume: jest.fn(),
  saveProfileStep: jest.fn(),
}));
jest.mock('./ProfilePreview', () => () => null);
jest.mock('./StepAbout', () => function StepAbout({ form }: {
  form: { education: { id?: string }[]; experience: { id?: string }[] };
}) {
  return <div>Loaded IDs: {form.education[0].id} {form.experience[0].id}</div>;
});
jest.mock('./StepBackground', () => () => null);
jest.mock('./StepSkills', () => () => null);

it('blocks setup on a failed profile load and retries with the saved IDs', async () => {
  window.localStorage.clear();
  (getProfileSetup as jest.Mock).mockReset()
    .mockRejectedValueOnce(new Error('Could not load your profile. Please try again.'))
    .mockResolvedValueOnce({
      username: 'test', location: '', dateOfBirth: '', about: '', avatarUrl: '', coverUrl: '',
      personas: [], education: [{ ...emptyEducation(), id: 'existing-edu', institution: 'College', level: 'Bachelor' }],
      experience: [{ ...emptyExperience(), id: 'existing-job', organisation: 'Employer', jobTitle: 'Engineer' }],
      skills: [], languages: [], certifications: [], linkedin: '', portfolio: '',
    });
  (getStoredResume as jest.Mock).mockResolvedValue(null);
  render(<ProfileSetupPage />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Your saved profile was not changed');
  expect(screen.queryByText(/Loaded IDs/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('Loaded IDs: existing-edu existing-job')).toBeInTheDocument();
});
