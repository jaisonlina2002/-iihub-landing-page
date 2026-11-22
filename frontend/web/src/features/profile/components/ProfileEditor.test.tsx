import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { getProfileSetup, saveProfileStep } from '@/features/profile/api/profileSetup';

import ProfileEditor from './ProfileEditor';
import { PROFILE_UPDATED_EVENT, editProfileSection } from './profileEvents';

jest.mock('@/features/profile/api/profileSetup', () => ({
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

  it('edits the whole profile, saves every step without touching the username, and announces the change', async () => {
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
    act(() => editProfileSection('experience'));
    expect(await screen.findByRole('dialog', { name: 'Edit Work experience' })).toBeInTheDocument();
    expect(await screen.findByDisplayValue('Acme Labs')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(saveMock).toHaveBeenCalledWith(2, expect.objectContaining({ experience: expect.any(Array) })));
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

  it('edits certifications in the combined editor and saves them along with every step', async () => {
    render(<ProfileEditor />);
    act(() => editProfileSection('certifications'));

    expect(await screen.findByRole('dialog', { name: 'Edit Certifications' })).toBeInTheDocument();
    expect(await screen.findByDisplayValue('AWS Cloud Practitioner')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Add certification' }));
    typeInto('cert-1-name', 'NPTEL Python');
    typeInto('cert-1-issuer', 'IIT Madras');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    // One save still writes all three steps; the new row travels with step 3.
    await waitFor(() => expect(saveMock).toHaveBeenCalledTimes(3));
    expect(saveMock.mock.calls[2][0]).toBe(3);
    const step3 = saveMock.mock.calls[2][1];
    expect(step3.certifications.map((c: { name: string }) => c.name)).toEqual(['AWS Cloud Practitioner', 'NPTEL Python']);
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
    await screen.findByRole('dialog', { name: 'Edit Skills & links' });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(saveMock).not.toHaveBeenCalled();
  });

  it('offers the five sections on the left rail only for the full-profile edit, and swaps the pane to the one picked', async () => {
    render(<ProfileEditor />);
    // No hint: the full editor, launched from Settings' profile card.
    act(() => editProfileSection());
    await screen.findByLabelText('About me');

    const rail = within(screen.getByRole('navigation', { name: 'Profile sections' }));
    expect(rail.getAllByRole('button').map((button) => button.textContent?.trim())).toEqual([
      'About you',
      'Education',
      'Work experience',
      'Certifications',
      'Skills & links',
    ]);
    expect(rail.getByRole('button', { name: 'About you' })).toHaveAttribute('aria-current', 'true');

    // Each click draws only that section's own fields.
    fireEvent.click(rail.getByRole('button', { name: 'Education' }));
    expect(await screen.findByRole('button', { name: 'Add another education' })).toBeInTheDocument();
    expect(screen.queryByLabelText('About me')).toBeNull();

    fireEvent.click(rail.getByRole('button', { name: 'Work experience' }));
    expect(await screen.findByDisplayValue('Acme Labs')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add another education' })).toBeNull();

    fireEvent.click(rail.getByRole('button', { name: 'Skills & links' }));
    expect(await screen.findByLabelText('Key skills')).toBeInTheDocument();

    fireEvent.click(rail.getByRole('button', { name: 'About you' }));
    expect(await screen.findByLabelText('About me')).toBeInTheDocument();
    expect(rail.getByRole('button', { name: 'About you' })).toHaveAttribute('aria-current', 'true');
  });

  it('opens a single section locked: no rail, only that section', async () => {
    render(<ProfileEditor />);
    act(() => editProfileSection('certifications'));

    expect(await screen.findByRole('dialog', { name: 'Edit Certifications' })).toBeInTheDocument();
    expect(await screen.findByDisplayValue('AWS Cloud Practitioner')).toBeInTheDocument();
    // The section rail does not exist here, and no other section is reachable.
    expect(screen.queryByRole('navigation', { name: 'Profile sections' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'About you' })).toBeNull();
    expect(screen.queryByLabelText('About me')).toBeNull();
  });

  it('takes Save to the section whose field is invalid', async () => {
    render(<ProfileEditor />);
    act(() => editProfileSection());
    await screen.findByLabelText('About me');
    // The bad value is on Certifications: go there via the rail.
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Profile sections' })).getByRole('button', { name: 'Certifications' }));
    await screen.findByDisplayValue('AWS Cloud Practitioner');

    typeInto('cert-0-year', '1900');
    // Wander off: the message belongs to Certifications, so Save goes there.
    const railNav = screen.getByRole('navigation', { name: 'Profile sections' });
    fireEvent.click(within(railNav).getByRole('button', { name: 'About you' }));
    await screen.findByLabelText('About me');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText(/Enter a year between 1950 and 2100/)).toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: 'Profile sections' })).getByRole('button', { name: 'Certifications' })).toHaveAttribute('aria-current', 'true');
    expect(saveMock).not.toHaveBeenCalled();
  });
});
