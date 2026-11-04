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
  certifications: [{ name: 'AWS Cloud Practitioner', issuer: 'Amazon Web Services', year: '2025', credentialUrl: '' }],
  languages: [],
  linkedin: '',
  portfolio: '',
};

/** Types into a field by its id (the certification rows share their label text). */
const typeInto = (id: string, value: string) => {
  fireEvent.change(document.getElementById(id) as HTMLInputElement, { target: { value } });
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

  it('edits About me, saves only that step without touching the username, and announces the change', async () => {
    const updated = jest.fn();
    window.addEventListener(PROFILE_UPDATED_EVENT, updated);
    render(<ProfileEditor />);

    act(() => editProfileSection('about'));
    const about = await screen.findByLabelText('About me');
    expect(about).toHaveValue('Builds robots.');
    // The counter is the field's own read-out, not a separate block of copy.
    expect(document.getElementById('edit-about-count')).toHaveTextContent('14/3000');
    expect(about).toHaveAttribute('aria-describedby', 'edit-about-help edit-about-count');

    fireEvent.change(about, { target: { value: 'Builds robots and drones.' } });
    expect(document.getElementById('edit-about-count')).toHaveTextContent('25/3000');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(saveMock).toHaveBeenCalledTimes(1));
    const [step, payload] = saveMock.mock.calls[0];
    expect(step).toBe(1);
    expect(payload).toMatchObject({ about: 'Builds robots and drones.', location: 'Chennai', personas: ['Student'] });
    expect(payload).not.toHaveProperty('username');
    expect(payload.avatarUrl).toBeUndefined();

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(updated).toHaveBeenCalled();
    window.removeEventListener(PROFILE_UPDATED_EVENT, updated);
  });

  it('shows the photo controls, the location help and the persona toggles of the redesigned about form', async () => {
    render(<ProfileEditor />);
    act(() => editProfileSection('about'));
    await screen.findByLabelText('About me');

    expect(screen.getByText('Add photo')).toBeInTheDocument();
    expect(screen.getByText(/We crop it to a square/i)).toBeInTheDocument();
    expect(screen.getByText(/so people nearby can find you/i)).toBeInTheDocument();

    const student = screen.getByRole('button', { name: 'Student' });
    expect(student).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(student);
    expect(student).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Mentor' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('opens work experience on its own, without the education list, and saves it as step 2', async () => {
    render(<ProfileEditor />);
    act(() => editProfileSection('experience'));

    expect(await screen.findByRole('dialog', { name: 'Edit work experience' })).toBeInTheDocument();
    expect(await screen.findByDisplayValue('Acme Labs')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Education' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(saveMock).toHaveBeenCalledWith(2, expect.objectContaining({ experience: expect.any(Array) })));
  });

  it('opens education on its own, without the work list', async () => {
    render(<ProfileEditor />);
    act(() => editProfileSection('education'));

    expect(await screen.findByRole('dialog', { name: 'Edit education' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Education' })).toBeInTheDocument();
    expect(screen.queryByDisplayValue('Acme Labs')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Work experience' })).toBeNull();
  });

  it('edits certifications on their own and saves only them as step 3', async () => {
    render(<ProfileEditor />);
    act(() => editProfileSection('certifications'));

    expect(await screen.findByRole('dialog', { name: 'Edit certifications' })).toBeInTheDocument();
    expect(await screen.findByDisplayValue('AWS Cloud Practitioner')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Education' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Add certification' }));
    typeInto('cert-1-name', 'NPTEL Python');
    typeInto('cert-1-issuer', 'IIT Madras');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(saveMock).toHaveBeenCalledTimes(1));
    const [step, payload] = saveMock.mock.calls[0];
    expect(step).toBe(3);
    expect(Object.keys(payload)).toEqual(['certifications']);
    expect(payload.certifications.map((c: { name: string }) => c.name)).toEqual(['AWS Cloud Practitioner', 'NPTEL Python']);
  });

  it('refuses a bad year or link, and a row with only half filled in, without saving', async () => {
    render(<ProfileEditor />);
    act(() => editProfileSection('certifications'));
    await screen.findByDisplayValue('AWS Cloud Practitioner');

    typeInto('cert-0-year', '1900');
    typeInto('cert-0-link', 'javascript:alert(1)');
    fireEvent.click(screen.getByRole('button', { name: 'Add certification' }));
    typeInto('cert-1-name', 'Half done');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText(/Enter a year between 1950 and 2100/)).toBeInTheDocument();
    expect(screen.getByText(/Enter a valid link starting with https/)).toBeInTheDocument();
    expect(screen.getByText('Enter who issued it.')).toBeInTheDocument();
    expect(saveMock).not.toHaveBeenCalled();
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
    await screen.findByRole('dialog', { name: 'Edit skills & links' });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(saveMock).not.toHaveBeenCalled();
  });
});
