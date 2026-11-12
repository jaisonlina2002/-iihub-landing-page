import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import PreferencesCard from './PreferencesCard';

/**
 * Each block on the Preferences card is a disclosure. A closed block is
 * `inert` and `aria-hidden`, so nothing inside it can be reached by keyboard
 * or read by a screen reader until it is opened.
 *
 * The attribute is set on the element rather than passed through JSX, because
 * the two React versions disagree about it: React 19 knows `inert` as a
 * boolean attribute and rejects the empty string React 18 wants, while React
 * 18 rejects the boolean React 19 wants and - worse - treats a false boolean
 * as the attribute being present, so an OPEN block would be inert.
 *
 * The two tests below are the guard for both halves of that: the first for
 * the warning, the second for the behaviour.
 */
describe('PreferencesCard', () => {
  it('does not warn about the inert attribute', () => {
    const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      render(<PreferencesCard />);
      // React logs the warning as a format string plus the attribute name, so
      // the whole call has to be read, not just its first argument.
      const warned = errors.mock.calls.filter((call) =>
        call.map((arg) => String(arg)).join(' ').includes('inert'),
      );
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

  it('does the same for the text size block', async () => {
    render(<PreferencesCard />);

    const toggle = screen.getByRole('button', { name: /Text size/i });
    const body = document.getElementById('preferences-text-body');
    expect(body).not.toBeNull();
    expect(body).toHaveAttribute('inert');

    await userEvent.click(toggle);
    expect(body).not.toHaveAttribute('inert');
  });
});
