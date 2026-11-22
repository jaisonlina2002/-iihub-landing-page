import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { AccountError, type AccountDetails } from '@/features/identity/api/account';

import AccountDetailsTiles from './AccountDetailsTiles';

const setDateOfBirth = jest.fn();
jest.mock('@/features/identity/api/account', () => ({
  ...jest.requireActual('@/features/identity/api/account'),
  setDateOfBirth: (...a: unknown[]) => setDateOfBirth(...a),
}));
jest.mock('@/features/identity/components/account/ContactDialog', () => ({ __esModule: true, default: () => null }));

const details = (over: Partial<AccountDetails> = {}): AccountDetails => ({
  fullName: 'Asha Rao',
  email: 'asha@example.test',
  phone: '',
  accountType: 'individual',
  emailVerified: true,
  phoneVerified: false,
  createdAt: '2026-10-01T10:00:00.000Z',
  dateOfBirth: '',
  hasPassword: true,
  authProvider: 'email',
  ...over,
});

describe('Date of birth in the account details', () => {
  beforeEach(() => setDateOfBirth.mockReset());

  it('says it is private, and offers to add it when there is none', () => {
    render(<AccountDetailsTiles details={details()} />);
    expect(screen.getByText('Date of birth')).toBeInTheDocument();
    expect(screen.getByText('Private')).toBeInTheDocument();
    expect(screen.getAllByText('Not added').length).toBeGreaterThan(0); // here, and the mobile row
    expect(screen.getByText(/Not shown on your profile/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add date of birth' })).toBeInTheDocument();
  });

  it('shows a saved date in words, with an Edit button', () => {
    render(<AccountDetailsTiles details={details({ dateOfBirth: '2008-04-23' })} />);
    expect(screen.getByText(/23 April 2008|April 23, 2008/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
  });

  it('saves the chosen day', async () => {
    setDateOfBirth.mockResolvedValue({ dateOfBirth: '2001-05-14' });
    render(<AccountDetailsTiles details={details()} />);

    await userEvent.click(screen.getByRole('button', { name: 'Add date of birth' }));
    await userEvent.type(screen.getByLabelText('Date of birth'), '2001-05-14');
    await userEvent.click(screen.getByRole('button', { name: 'Save date of birth' }));

    expect(setDateOfBirth).toHaveBeenCalledWith('2001-05-14');
    expect(await screen.findByText(/14 May 2001|May 14, 2001/)).toBeInTheDocument();
  });

  it('refuses an empty day without asking the server', async () => {
    render(<AccountDetailsTiles details={details()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Add date of birth' }));

    await userEvent.click(screen.getByRole('button', { name: 'Save date of birth' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter your date of birth.');

    expect(setDateOfBirth).not.toHaveBeenCalled();
  });

  it('shows why when the date is locked', async () => {
    setDateOfBirth.mockRejectedValue(new AccountError('Your date of birth is locked. Contact support to correct it.', 409));
    render(<AccountDetailsTiles details={details({ dateOfBirth: '2008-04-23' })} />);

    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
    await userEvent.clear(screen.getByLabelText('Date of birth'));
    await userEvent.type(screen.getByLabelText('Date of birth'), '1990-01-01');
    await userEvent.click(screen.getByRole('button', { name: 'Save date of birth' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Your date of birth is locked');
  });

  it('has no date of birth row for an organisation account', () => {
    render(<AccountDetailsTiles details={details({ accountType: 'organization' })} />);
    expect(screen.queryByText('Date of birth')).toBeNull();
  });
});
