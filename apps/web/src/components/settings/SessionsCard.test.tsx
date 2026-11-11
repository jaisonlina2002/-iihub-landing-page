import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { SessionsCard } from './SessionsCard';

const fetchSessions = jest.fn();
const fetchLoginActivity = jest.fn();
const signOutSession = jest.fn();
const signOutOtherSessions = jest.fn();

jest.mock('@/lib/api/loginActivity', () => ({
  fetchSessions: (...a: unknown[]) => fetchSessions(...a),
  fetchLoginActivity: (...a: unknown[]) => fetchLoginActivity(...a),
  signOutSession: (...a: unknown[]) => signOutSession(...a),
  signOutOtherSessions: (...a: unknown[]) => signOutOtherSessions(...a),
  SESSION_POLICY: { maxDevices: 3, idleMinutes: 60, lifetimeDays: 30, rememberedDays: 30 },
}));

const SESSIONS = [
  {
    id: 's-1',
    deviceId: 'd-1',
    device: 'Chrome on Windows',
    maskedIp: '203.0.113.x',
    createdAt: '2026-11-01T10:00:00.000Z',
    lastSeenAt: '2026-11-10T10:00:00.000Z',
    current: true,
  },
  {
    id: 's-2',
    deviceId: 'd-2',
    device: 'Safari on iPhone',
    maskedIp: '198.51.100.x',
    createdAt: '2026-11-01T10:00:00.000Z',
    lastSeenAt: '2026-11-09T10:00:00.000Z',
    current: false,
  },
];

const EVENTS = [
  {
    id: 'e-1',
    result: 'failure',
    action: 'login_failed',
    device: 'Firefox on Linux',
    maskedIp: '192.0.2.x',
    at: '2026-11-10T09:00:00.000Z',
  },
  {
    id: 'e-2',
    result: 'success',
    action: 'login',
    device: 'Chrome on Windows',
    maskedIp: '203.0.113.x',
    at: '2026-11-10T08:00:00.000Z',
  },
];

describe('SessionsCard', () => {
  beforeEach(() => {
    fetchSessions.mockReset().mockResolvedValue(SESSIONS);
    fetchLoginActivity.mockReset().mockResolvedValue(EVENTS);
    signOutSession.mockReset().mockResolvedValue(undefined);
    signOutOtherSessions.mockReset().mockResolvedValue(1);
  });

  it('lists every device, marks this one, and shows the masked network', async () => {
    render(<SessionsCard />);

    await waitFor(() => expect(screen.getByText('Chrome on Windows')).toBeInTheDocument());
    expect(screen.getByText('Safari on iPhone')).toBeInTheDocument();
    expect(screen.getByText('This device')).toBeInTheDocument();
    // The masked network is shown for the device.
    expect(screen.getAllByText(/203\.0\.113\.x/).length).toBeGreaterThan(0);
    // The full address is never shown: the server already masked it.
    expect(screen.queryByText(/203\.0\.113\.42/)).toBeNull();
  });

  it('says in plain words that the network is shortened and old devices go', async () => {
    render(<SessionsCard />);
    await waitFor(() => expect(screen.getByText(/shortened/)).toBeInTheDocument());
    expect(screen.getByText(/six months/)).toBeInTheDocument();
  });

  it('offers to sign out another session, and leaves this one alone', async () => {
    render(<SessionsCard />);
    await waitFor(() => expect(screen.getByText('Safari on iPhone')).toBeInTheDocument());

    // Only the other device has a sign-out button.
    expect(screen.getAllByRole('button', { name: /Sign out/ })).toHaveLength(2);
    await userEvent.click(screen.getByRole('button', { name: 'Sign out Safari on iPhone' }));

    await waitFor(() => expect(signOutSession).toHaveBeenCalledWith('s-2'));
  });

  it('signs out every other session at once', async () => {
    render(<SessionsCard />);
    await waitFor(() => expect(screen.getByText('Chrome on Windows')).toBeInTheDocument());

    await userEvent.click(screen.getByRole('button', { name: 'Sign out all other devices' }));
    await waitFor(() => expect(signOutOtherSessions).toHaveBeenCalled());
  });

  it('shows failed sign-ins as well as successful ones', async () => {
    render(<SessionsCard />);
    await waitFor(() => expect(screen.getByText(/Failed sign-in/)).toBeInTheDocument());
    expect(screen.getByText(/Sign-in/)).toBeInTheDocument();
    expect(screen.getByText('Failed')).toBeInTheDocument();
  });

  it('says what went wrong when the sessions cannot be read', async () => {
    fetchSessions.mockRejectedValue(new Error('Network down'));
    render(<SessionsCard />);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Network down'));
  });
  it('says how sessions work, how many devices are in use, and what to do about one you do not recognise', async () => {
    render(<SessionsCard />);
    await waitFor(() => expect(screen.getByText('Chrome on Windows')).toBeInTheDocument());
    const rules = screen.getByRole('list', { name: 'How sessions work' });
    expect(rules).toHaveTextContent('Up to 3 devices at once');
    expect(rules).toHaveTextContent('60 minutes without activity, and every 30 days');
    expect(rules).toHaveTextContent('remembered for 30 days');
    expect(rules).toHaveTextContent('We email you when a new device signs in');
    expect(screen.getByText(/of 3 devices/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'change your password' })).toHaveAttribute('href', '#password-security');
  });
});
