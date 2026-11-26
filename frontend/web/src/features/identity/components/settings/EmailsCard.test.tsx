import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import type { AccountEmails } from '@/features/identity/api/emails';
import EmailsCard from './EmailsCard';

const api = {
  fetchEmails: jest.fn(),
  addEmail: jest.fn(),
  resendEmailCode: jest.fn(),
  verifyEmail: jest.fn(),
  makePrimaryEmail: jest.fn(),
  removeEmail: jest.fn(),
};
jest.mock('@/features/identity/api/emails', () => ({
  fetchEmails: (...a: unknown[]) => api.fetchEmails(...a),
  addEmail: (...a: unknown[]) => api.addEmail(...a),
  resendEmailCode: (...a: unknown[]) => api.resendEmailCode(...a),
  verifyEmail: (...a: unknown[]) => api.verifyEmail(...a),
  makePrimaryEmail: (...a: unknown[]) => api.makePrimaryEmail(...a),
  removeEmail: (...a: unknown[]) => api.removeEmail(...a),
}));

const gmail = { id: 'e1', email: 'asha@gmail.com', isPrimary: true, isVerified: true, verifiedAt: '2026-11-26T09:00:00.000Z', workDomain: false };
const work = (verified: boolean) => ({
  id: 'e2',
  email: 'asha@iitm.ac.in',
  isPrimary: false,
  isVerified: verified,
  verifiedAt: verified ? '2026-11-26T09:05:00.000Z' : null,
  workDomain: true,
});
const view = (emails: AccountEmails['emails'], verified = false): AccountEmails => ({
  emails,
  verified,
  verifiedDomain: verified ? 'iitm.ac.in' : null,
});

beforeEach(() => {
  Object.values(api).forEach((fn) => fn.mockReset());
});

describe('Settings -> Emails', () => {
  it('invites a Gmail user to add a work email, with the privacy notice beside it', async () => {
    api.fetchEmails.mockResolvedValue(view([gmail]));
    render(<EmailsCard />);

    expect(await screen.findByText('asha@gmail.com')).toBeInTheDocument();
    expect(screen.getByText(/Add and verify your institution or work email/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Privacy notice' })).toHaveAttribute('href', '/privacy');
    expect(screen.getByText('Sign-in email')).toBeInTheDocument();
    // The sign-in email cannot be removed here.
    expect(screen.queryByRole('button', { name: 'Remove asha@gmail.com' })).toBeNull();
  });

  it('adds a work email, takes the code and shows the badge', async () => {
    api.fetchEmails.mockResolvedValue(view([gmail]));
    api.addEmail.mockResolvedValue(view([gmail, work(false)]));
    api.verifyEmail.mockResolvedValue(view([gmail, work(true)], true));
    render(<EmailsCard />);
    await screen.findByText('asha@gmail.com');

    fireEvent.change(screen.getByLabelText('Add an email'), { target: { value: 'Asha@IITM.ac.in' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add email' }));
    expect(await screen.findByText('We sent a 6-digit code to asha@iitm.ac.in.')).toBeInTheDocument();
    expect(api.addEmail).toHaveBeenCalledWith('Asha@IITM.ac.in');

    const codeBox = screen.getByLabelText('Code sent to asha@iitm.ac.in');
    fireEvent.change(codeBox, { target: { value: '12a3456' } });
    expect(codeBox).toHaveValue('123456');
    fireEvent.click(screen.getByRole('button', { name: 'Verify' }));

    await waitFor(() => expect(api.verifyEmail).toHaveBeenCalledWith('e2', '123456'));
    expect(await screen.findByText(/You have the verified badge/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Verified' })).toBeInTheDocument();
  });

  it('asks for the password before making another address the sign-in email', async () => {
    api.fetchEmails.mockResolvedValue(view([gmail, work(true)], true));
    api.makePrimaryEmail.mockResolvedValue(
      view([{ ...work(true), isPrimary: true }, { ...gmail, isPrimary: false }], true),
    );
    render(<EmailsCard />);
    await screen.findByText('asha@iitm.ac.in');

    fireEvent.click(screen.getByRole('button', { name: 'Make sign-in email' }));
    const confirm = screen.getByRole('button', { name: 'Confirm' });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Your password, to change your sign-in email'), { target: { value: 'Secret@123' } });
    fireEvent.click(confirm);

    await waitFor(() => expect(api.makePrimaryEmail).toHaveBeenCalledWith('e2', 'Secret@123'));
    expect(await screen.findByText('asha@iitm.ac.in is now your sign-in email.')).toBeInTheDocument();
  });

  it('removes a secondary address, and shows the server reason when refused', async () => {
    api.fetchEmails.mockResolvedValue(view([gmail, work(true)], true));
    api.removeEmail.mockRejectedValueOnce(new Error('You need at least one verified email on your account.'));
    api.removeEmail.mockResolvedValueOnce(view([gmail]));
    render(<EmailsCard />);
    await screen.findByText('asha@iitm.ac.in');

    fireEvent.click(screen.getByRole('button', { name: 'Remove asha@iitm.ac.in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('You need at least one verified email on your account.');

    fireEvent.click(screen.getByRole('button', { name: 'Remove asha@iitm.ac.in' }));
    await waitFor(() => expect(screen.queryByText('asha@iitm.ac.in')).toBeNull());
    expect(within(screen.getByRole('list', { name: 'Your email addresses' })).getAllByRole('listitem')).toHaveLength(1);
  });

  it('offers a retry when the list cannot be loaded', async () => {
    api.fetchEmails.mockRejectedValueOnce(new Error('We could not reach the server.'));
    api.fetchEmails.mockResolvedValueOnce(view([gmail]));
    render(<EmailsCard />);

    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('asha@gmail.com')).toBeInTheDocument();
  });
});
