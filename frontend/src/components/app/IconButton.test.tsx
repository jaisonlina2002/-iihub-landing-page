import { fireEvent, render, screen } from '@testing-library/react';

import { ICON } from './icons';
import IconButton from './IconButton';

describe('IconButton', () => {
  it('is named by its word for a screen reader, and shows that word as a tooltip', () => {
    const onClick = jest.fn();
    render(<IconButton icon={ICON.edit} label="Change" onClick={onClick} />);

    const button = screen.getByRole('button', { name: 'Change' });
    expect(button).toHaveAttribute('aria-label', 'Change');
    // The visible word is only the tooltip, hidden from assistive tech so it is not read twice.
    expect(screen.getByText('Change')).toHaveAttribute('aria-hidden', 'true');
    // No visible text label besides the tooltip, and the icon itself is decorative.
    expect(button.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');

    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('can be a link, and keeps its word as the link name', () => {
    render(<IconButton href="/settings" icon={ICON.sliders} label="Settings & privacy" />);
    expect(screen.getByRole('link', { name: 'Settings & privacy' })).toHaveAttribute('href', '/settings');
  });

  it('does nothing while disabled, and can submit a form', () => {
    const onSubmit = jest.fn((e: React.FormEvent) => e.preventDefault());
    const onClick = jest.fn();
    render(
      <form onSubmit={onSubmit}>
        <IconButton type="submit" icon={ICON.key} label="Change password" />
        <IconButton icon={ICON.trash} label="Remove" disabled onClick={onClick} />
      </form>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(onClick).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});
