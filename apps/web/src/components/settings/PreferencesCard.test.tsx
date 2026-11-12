import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import PreferencesCard from './PreferencesCard';

/**
 * Each block on the Preferences card is a disclosure. A closed block is
 * `inert` and `aria-hidden`, so nothing inside it can be reached by keyboard
 * or read by a screen reader until it is opened.
 *
 * `inert` has to be given to React as a boolean. It used to be spread in as an
 * empty string, which React 19 rejects ("Received an empty string for a
 * boolean attribute `inert`"), so the first test here is the guard for that.
 */
describe('PreferencesCard', () => {
  it('does not warn about an empty string for the boolean inert attribute', () => {
    const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      render(<PreferencesCard />);
      // React logs the warning as a format string plus the attribute name, so
      // the whole call has to be read, not just its first argument.
      const warned = errors.mock.calls.filter((call) => call.map((arg) => String(arg)).join(' ').includes('inert'));
      expect(warned).toHaveLength(0);
    } finally {
      errors.mockRestore();
    }
  });

  it('keeps a closed block out of the tab order, and lets it back in when opened', async () => {
    render(<PreferencesCard />);

    const toggle = screen.getByRole('button', { name: /Region & formats/i });
    const body = document.getElementById('preferences-region-body');
    expect(body).not.toBeNull();

    // Closed: the body carries the attribute, and is hidden from a screen reader.
    expect(body).toHaveAttribute('inert');
    expect(body).toHaveAttribute('aria-hidden', 'true');

    await userEvent.click(toggle);

    // Open: both are gone, so the fields inside can be reached.
    expect(body).not.toHaveAttribute('inert');
    expect(body).toHaveAttribute('aria-hidden', 'false');
  });
});
