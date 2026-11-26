import { render, screen } from '@testing-library/react';

import VerifiedTick, { VERIFIED_EMAIL_HINT } from './VerifiedTick';

describe('VerifiedTick', () => {
  it('is announced as "Verified" with a tooltip saying what was verified (not colour alone)', () => {
    render(<VerifiedTick />);
    const tick = screen.getByRole('img', { name: 'Verified' });
    expect(tick).toHaveAttribute('title', 'Verified work email');
    // The drawing itself is hidden from screen readers; the label speaks.
    expect(tick.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('takes another tooltip for an organisation', () => {
    render(<VerifiedTick title="Verified organisation" size="lg" />);
    expect(screen.getByRole('img', { name: 'Verified' })).toHaveAttribute('title', 'Verified organisation');
  });

  it('has the sign-up hint in plain words', () => {
    expect(VERIFIED_EMAIL_HINT).toBe('Use your institution or work email to get a verified ✓ badge.');
  });
});
