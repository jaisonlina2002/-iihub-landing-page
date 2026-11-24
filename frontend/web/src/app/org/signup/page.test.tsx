import { render } from '@testing-library/react';

import OrgSignupPage from './page';

const push = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => new URLSearchParams(''),
}));

const registerOrganisation = jest.fn();
jest.mock('@/features/organization/api/org', () => ({
  registerOrganisation: (...args: unknown[]) => registerOrganisation(...args),
}));

jest.mock('@/shared/session/useMe', () => ({
  useMe: () => ({ me: null, error: 'signed out' }),
}));

// The form itself is covered elsewhere: here it hands the page a finished
// submission, so only what the page does with the answer is tested.
let submit: ((values: Record<string, unknown>) => Promise<void>) | undefined;
jest.mock('@/features/identity/components/OrgSignupForm', () => ({
  __esModule: true,
  default: ({ onSubmit }: { onSubmit: (values: Record<string, unknown>) => Promise<void> }) => {
    submit = onSubmit;
    return null;
  },
}));

const values = {
  organisationName: ' Acme Labs ',
  organisationType: 'startup',
  contactPersonName: 'Asha Rao',
  designation: 'Founder',
  workEmail: ' asha@acme.in ',
  mobile: '9876543210',
  website: '',
  password: 'Password@123',
  terms: true,
};

describe('Organisation sign-up page', () => {
  beforeEach(() => {
    push.mockReset();
    registerOrganisation.mockReset();
    submit = undefined;
  });

  it('sends the admin to enter the code that was emailed to them', async () => {
    registerOrganisation.mockResolvedValueOnce({ verification: 'sent' });
    render(<OrgSignupPage />);

    await submit!(values);

    expect(registerOrganisation).toHaveBeenCalledWith(
      expect.objectContaining({ organisationName: 'Acme Labs', email: 'asha@acme.in' }),
    );
    expect(push).toHaveBeenCalledTimes(1);
    const url = new URL(push.mock.calls[0][0], 'http://localhost');
    expect(url.pathname).toBe('/otp');
    expect(url.searchParams.get('identifier')).toBe('asha@acme.in');
    expect(url.searchParams.get('kind')).toBe('org');
    expect(url.searchParams.get('resend')).toBeNull();
  });

  it('still goes to the code screen when the email could not be sent, and says so', async () => {
    registerOrganisation.mockResolvedValueOnce({ verification: 'failed' });
    render(<OrgSignupPage />);

    await submit!(values);

    const url = new URL(push.mock.calls[0][0], 'http://localhost');
    expect(url.pathname).toBe('/otp');
    expect(url.searchParams.get('resend')).toBe('1');
  });

  it('does not move on when sign-up is refused', async () => {
    registerOrganisation.mockRejectedValueOnce(new Error('That email domain is already registered'));
    render(<OrgSignupPage />);

    await expect(submit!(values)).rejects.toThrow();
    expect(push).not.toHaveBeenCalled();
  });
});
