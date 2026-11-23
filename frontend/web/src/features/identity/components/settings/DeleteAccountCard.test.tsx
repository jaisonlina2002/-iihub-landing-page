import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { AccountError } from '@/features/identity/api/account';

import DeleteAccountCard from './DeleteAccountCard';

const deleteAccount = jest.fn();
jest.mock('@/features/identity/api/account', () => ({
  ...jest.requireActual('@/features/identity/api/account'),
  deleteAccount: (...a: unknown[]) => deleteAccount(...a),
}));

const assign = jest.fn();
jest.mock('@/shared/layout/navigation', () => ({ navigateTo: (...a: unknown[]) => assign(...a) }));

describe('DeleteAccountCard', () => {
  beforeEach(() => {
    deleteAccount.mockReset();
    assign.mockReset();
  });

  const open = async () => {
    render(<DeleteAccountCard />);
    await userEvent.click(screen.getByRole('button', { name: 'Delete my account' }));
  };

  it('does nothing until the person opens the confirmation, and says what goes and what stays', async () => {
    render(<DeleteAccountCard />);
    expect(screen.queryByRole('form', { name: 'Confirm account deletion' })).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Delete my account' }));
    const form = screen.getByRole('form', { name: 'Confirm account deletion' });
    expect(form).toHaveTextContent('Your profile, education, work history, resume, posts, reviews');
    expect(form).toHaveTextContent('Any credits left on your account are lost');
    expect(form).toHaveTextContent('record of credit movements');
    expect(form).toHaveTextContent('security log');
  });

  it('keeps the delete button off until DELETE is typed exactly', async () => {
    await open();
    const submit = screen.getByRole('button', { name: 'Delete permanently' });
    expect(submit).toBeDisabled();

    await userEvent.type(screen.getByLabelText('Type DELETE to confirm'), 'delete');
    expect(submit).toBeDisabled(); // the word is case-sensitive

    await userEvent.clear(screen.getByLabelText('Type DELETE to confirm'));
    await userEvent.type(screen.getByLabelText('Type DELETE to confirm'), 'DELETE');
    expect(submit).toBeEnabled();
  });

  it('erases the account, sends the password when one is typed, and leaves the signed-in pages', async () => {
    deleteAccount.mockResolvedValue({ deleted: true });
    await open();
    await userEvent.type(screen.getByLabelText('Type DELETE to confirm'), 'DELETE');
    await userEvent.type(screen.getByLabelText(/Your password/), 'secret-pass');
    await userEvent.click(screen.getByRole('button', { name: 'Delete permanently' }));

    expect(deleteAccount).toHaveBeenCalledWith('secret-pass');
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/login?deleted=1'));
  });

  it('sends no password for an account that signs in with Google', async () => {
    deleteAccount.mockResolvedValue({ deleted: true });
    await open();
    await userEvent.type(screen.getByLabelText('Type DELETE to confirm'), 'DELETE');
    await userEvent.click(screen.getByRole('button', { name: 'Delete permanently' }));
    expect(deleteAccount).toHaveBeenCalledWith(undefined);
  });

  it('shows the server message and stays on the page when the deletion is refused', async () => {
    deleteAccount.mockRejectedValue(new AccountError('That password is not right.', 403));
    await open();
    await userEvent.type(screen.getByLabelText('Type DELETE to confirm'), 'DELETE');
    await userEvent.type(screen.getByLabelText(/Your password/), 'wrong');
    await userEvent.click(screen.getByRole('button', { name: 'Delete permanently' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('That password is not right.');
    expect(assign).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Delete permanently' })).toBeEnabled();
  });

  it('closes and forgets what was typed on Cancel', async () => {
    await open();
    await userEvent.type(screen.getByLabelText('Type DELETE to confirm'), 'DELETE');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('form', { name: 'Confirm account deletion' })).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Delete my account' }));
    expect(screen.getByLabelText('Type DELETE to confirm')).toHaveValue('');
  });
});
