import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { SecureAccountFlow } from './SecureAccountFlow';

/** This machine is slow; give the asynchronous UI a moment to settle. */
const settle = (fn: () => void) => waitFor(fn, { timeout: 5000 });

const fetchSessions = jest.fn();
const signOutSession = jest.fn();
const signOutOtherSessions = jest.fn();

jest.mock('@/features/identity/api/loginActivity', () => ({
  fetchSessions: (...a: unknown[]) => fetchSessions(...a),
  signOutSession: (...a: unknown[]) => signOutSession(...a),
  signOutOtherSessions: (...a: unknown[]) => signOutOtherSessions(...a),
}));

jest.mock('@/shared/api-client/client', () => ({
  getErrorMessage: (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.'),
}));

const SESSIONS = [
  {
    id: 's-1',
    deviceId: 'd-1',
    device: 'Chrome on Windows',
    maskedIp: '203.0.113.x',
    createdAt: '2026-11-01T10:00:00.000Z',
    lastSeenAt: '2026-11-13T10:00:00.000Z',
    current: true,
  },
  {
    id: 's-2',
    deviceId: 'd-2',
    device: 'Safari on iPhone',
    maskedIp: '198.51.100.x',
    createdAt: '2026-11-01T10:00:00.000Z',
    lastSeenAt: '2026-11-13T09:00:00.000Z',
    current: false,
  },
];

describe('SecureAccountFlow: the way in when a sign-in is not yours', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    fetchSessions.mockResolvedValue(SESSIONS);
    signOutSession.mockResolvedValue(undefined);
    signOutOtherSessions.mockResolvedValue(undefined);
  });

  it('TC_LOGIN_014: names the sign-in the person did not recognise', async () => {
    render(<SecureAccountFlow suspect="Safari on iPhone" onClose={jest.fn()} />);
    await settle(() => expect(screen.getByRole('dialog', { name: 'Secure my account' })).toBeInTheDocument());
    expect(screen.getByText('Safari on iPhone')).toBeInTheDocument();
  });

  it('lists the devices, marking the one they did not recognise', async () => {
    render(<SecureAccountFlow suspect="Safari on iPhone" onClose={jest.fn()} />);
    await settle(() => expect(screen.getByLabelText('Your devices')).toBeInTheDocument());

    const devices = within(screen.getByLabelText('Your devices')).getAllByRole('listitem');
    expect(devices[1]).toHaveTextContent('Not you?');
  });

  it('TC_LOGIN_015: ends the device they did not recognise', async () => {
    render(<SecureAccountFlow suspect="Safari on iPhone" onClose={jest.fn()} />);
    await settle(() => expect(screen.getByLabelText('Your devices')).toBeInTheDocument());

    await userEvent.click(screen.getByRole('button', { name: 'Sign out Safari on iPhone' }));
    await settle(() => expect(signOutSession).toHaveBeenCalledWith('s-2'));
  });

  it('ends the other devices only when they ask for it', async () => {
    render(<SecureAccountFlow onClose={jest.fn()} />);
    await settle(() => expect(screen.getByLabelText('Your devices')).toBeInTheDocument());
    expect(signOutOtherSessions).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Sign out all other devices' }));
    await settle(() => expect(signOutOtherSessions).toHaveBeenCalled());
  });

  it('TC_LOGIN_016: sends them to the password, and says two-step verification is not on yet', async () => {
    render(<SecureAccountFlow onClose={jest.fn()} />);
    await settle(() => expect(screen.getByLabelText('Your devices')).toBeInTheDocument());

    expect(screen.getByRole('link', { name: /Change my password/ })).toHaveAttribute('href', '/settings#password-security');
    expect(screen.getByText(/Two-step verification is not switched on yet/)).toBeInTheDocument();
  });

  it('never shows a session id, a token or a full network address', async () => {
    render(<SecureAccountFlow onClose={jest.fn()} />);
    await settle(() => expect(screen.getByLabelText('Your devices')).toBeInTheDocument());
    expect(screen.getByRole('dialog').textContent).not.toMatch(/session id|token|\d{1,3}(\.\d{1,3}){3}/i);
  });
});
