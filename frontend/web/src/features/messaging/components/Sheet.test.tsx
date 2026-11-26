import { render, screen } from '@testing-library/react';

import Sheet from './Sheet';

describe('Sheet', () => {
  it('portals above the page with a blurred dim backdrop', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);

    render(
      <div data-testid="host">
        <Sheet open title="Message Riya" onClose={jest.fn()}>
          <p>body</p>
        </Sheet>
      </div>,
      { container: host },
    );

    const dialog = screen.getByRole('dialog', { name: 'Message Riya' });
    expect(host.contains(dialog)).toBe(false);
    expect(document.body.contains(dialog)).toBe(true);
    expect(dialog.parentElement?.className).toContain('z-[80]');
    const closes = screen.getAllByRole('button', { name: 'Close' });
    expect(closes.some((button) => button.className.includes('backdrop-blur-sm'))).toBe(true);
  });
});
