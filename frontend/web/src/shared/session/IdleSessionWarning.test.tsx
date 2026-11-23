import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { IdleSessionWarning, MINUTES_LEFT } from './IdleSessionWarning';

describe('TC_SESS_010: IdleSessionWarning: five minutes before the session ends', () => {
  it('says how long is left and offers the two ways out', () => {
    const onStaySignedIn = jest.fn();
    const onSignOut = jest.fn();
    render(<IdleSessionWarning onStaySignedIn={onStaySignedIn} onSignOut={onSignOut} />);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveTextContent(`You'll be signed out in ${MINUTES_LEFT} minutes`);
    expect(screen.getByRole('button', { name: 'Stay signed in' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
  });

  it('keeps the session when the person stays', async () => {
    const onStaySignedIn = jest.fn().mockResolvedValue(undefined);
    render(<IdleSessionWarning onStaySignedIn={onStaySignedIn} onSignOut={jest.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Stay signed in' }));
    await waitFor(() => expect(onStaySignedIn).toHaveBeenCalled());
  });

  it('signs out when the person chooses to', () => {
    const onSignOut = jest.fn();
    render(<IdleSessionWarning onStaySignedIn={jest.fn()} onSignOut={onSignOut} />);

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(onSignOut).toHaveBeenCalled();
  });

  it('puts the focus on the sign-out button, so a keyboard can answer it', () => {
    render(<IdleSessionWarning onStaySignedIn={jest.fn()} onSignOut={jest.fn()} />);
    expect(screen.getByRole('button', { name: 'Sign out' })).toHaveFocus();
  });

  it('never shows a token or a full network address', () => {
    render(<IdleSessionWarning onStaySignedIn={jest.fn()} onSignOut={jest.fn()} />);
    expect(screen.getByRole('dialog').textContent).not.toMatch(/session id|token|\d{1,3}(\.\d{1,3}){3}/i);
  });
});
