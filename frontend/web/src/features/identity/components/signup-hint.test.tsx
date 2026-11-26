import { fireEvent, render, screen } from '@testing-library/react';

import { VERIFIED_EMAIL_HINT } from '@/shared/ui/VerifiedTick';
import IndividualSignupForm from './IndividualSignupForm';

jest.mock('./GoogleSignupButton', () => ({ __esModule: true, default: () => null }));

describe('open sign-up: the verified-badge hint', () => {
  it('sits under the email field of the individual sign-up, and no address is refused for its domain', () => {
    render(<IndividualSignupForm onSubmit={jest.fn()} />);
    fireEvent.click(screen.getByText('Individual'));
    expect(screen.getByText(VERIFIED_EMAIL_HINT)).toBeInTheDocument();
    expect(screen.queryByText(/Personal mailboxes such as Gmail/)).toBeNull();
  });
});
