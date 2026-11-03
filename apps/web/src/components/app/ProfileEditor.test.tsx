import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { getProfileSetup, saveProfileStep } from '@/lib/api/profileSetup';

import ProfileEditor from './ProfileEditor';
import { PROFILE_UPDATED_EVENT, editProfileSection } from './profileEvents';

jest.mock('@/lib/api/profileSetup', () => ({
  getProfileSetup: jest.fn(),
  saveProfileStep: jest.fn(),
}));

const empty = { month: '', year: '' };
const saved = {
  username: 'asha',
  location: 'Chennai',
  about: 'Builds robots.',
  avatarUrl: '',
  personas: ['Student'],
  education: [],
  experience: [{ organisation: 'Acme Labs', jobTitle: 'Intern', start: { month: '1', year: '2026' }, end: empty, current: true }],
  skills: ['ROS2'],
  languages: [],
  linkedin: '',
  portfolio: '',
};

const getMock = getProfileSetup as jest.Mock;
const saveMock = saveProfileStep as jest.Mock;

describe('Profile editor', () => {
  beforeEach(() => {
    getMock.mockReset().mockResolvedValue(saved);
    saveMock.mockReset().mockResolvedValue(saved);
  });

  it('is closed until a section asks for it', () => {
    render(<ProfileEditor />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('edits the whole profile, saves every step without touching the username, and announces the change', async () => {
    const updated = jest.fn();
    window.addEventListener(PROFILE_UPDATED_EVENT, updated);
    render(<ProfileEditor />);

    act(() => editProfileSection('about'));
    const about = await screen.findByLabelText('About me');
    expect(about).toHaveValue('Builds robots.');

    fireEvent.change(about, { target: { value: 'Builds robots and drones.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    // One save writes all three steps: about, timeline, then skills.
    await waitFor(() => expect(saveMock).toHaveBeenCalledTimes(3));
    expect(saveMock.mock.calls.map((call) => call[0])).toEqual([1, 2, 3]);
    const [step, payload] = saveMock.mock.calls[0];
    expect(step).toBe(1);
    expect(payload).toMatchObject({ about: 'Builds robots and drones.', location: 'Chennai', personas: ['Student'] });
    expect(payload).not.toHaveProperty('username');
    expect(payload.avatarUrl).toBeUndefined();

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(updated).toHaveBeenCalled();
    window.removeEventListener(PROFILE_UPDATED_EVENT, updated);
  });

  it('opens with the saved career timeline and saves it as step 2', async () => {
    render(<ProfileEditor />);
    act(() => editProfileSection('timeline'));

    expect(await screen.findByRole('dialog', { name: 'Edit Profile' })).toBeInTheDocument();
    expect(await screen.findByDisplayValue('Acme Labs')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(saveMock).toHaveBeenCalledWith(2, expect.objectContaining({ experience: expect.any(Array) })));
  });

  it('keeps the editor open and shows the message when saving fails', async () => {
    saveMock.mockRejectedValueOnce(new Error('Could not save right now.'));
    render(<ProfileEditor />);
    act(() => editProfileSection('about'));
    await screen.findByLabelText('About me');

    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save right now.');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('closes on Cancel without saving', async () => {
    render(<ProfileEditor />);
    act(() => editProfileSection('skills'));
    await screen.findByRole('dialog', { name: 'Edit Profile' });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(saveMock).not.toHaveBeenCalled();
  });
});
