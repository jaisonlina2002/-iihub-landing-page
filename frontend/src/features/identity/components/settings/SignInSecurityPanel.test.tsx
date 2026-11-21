import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { SignInSecurityPanel } from './SignInSecurityPanel';

/** This machine is slow; give the asynchronous UI a moment to settle. */
const settle = (fn: () => void) => waitFor(fn, { timeout: 5000 });

const fetchSessions = jest.fn();
const fetchLoginActivity = jest.fn();
const fetchTrustedDevices = jest.fn();
const forgetTrustedDevice = jest.fn();
const forgetTrustedDevices = jest.fn();
const signOutSession = jest.fn();
const signOutOtherSessions = jest.fn();

jest.mock('@/features/identity/api/loginActivity', () => ({
  fetchSessions: (...a: unknown[]) => fetchSessions(...a),
  fetchLoginActivity: (...a: unknown[]) => fetchLoginActivity(...a),
  fetchTrustedDevices: (...a: unknown[]) => fetchTrustedDevices(...a),
  forgetTrustedDevice: (...a: unknown[]) => forgetTrustedDevice(...a),
  forgetTrustedDevices: (...a: unknown[]) => forgetTrustedDevices(...a),
  signOutSession: (...a: unknown[]) => signOutSession(...a),
  signOutOtherSessions: (...a: unknown[]) => signOutOtherSessions(...a),
  SESSION_POLICY: { maxDevices: 3, idleMinutes: 60, lifetimeDays: 30, rememberedDays: 30 },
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
    lastSeenAt: '2026-11-12T10:00:00.000Z',
    current: false,
  },
];

const EVENTS = [
  {
    id: 'e-1',
    result: 'success',
    action: 'login',
    device: 'Firefox on Linux',
    maskedIp: '192.0.2.x',
    at: '2026-11-13T09:00:00.000Z',
  },
  {
    id: 'e-2',
    result: 'failure',
    action: 'login_failed',
    device: 'Chrome on Windows',
    maskedIp: '203.0.113.x',
    at: '2026-11-13T08:00:00.000Z',
  },
];

const TRUSTED = [
  { id: 'a'.repeat(64), device: 'Chrome on Windows', trustedAt: '2026-11-02T10:00:00.000Z' },
];

describe('SignInSecurityPanel: where you are signed in, and what you can do', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    fetchSessions.mockResolvedValue(SESSIONS);
    fetchLoginActivity.mockResolvedValue(EVENTS);
    fetchTrustedDevices.mockResolvedValue(TRUSTED);
    forgetTrustedDevice.mockResolvedValue(undefined);
    forgetTrustedDevices.mockResolvedValue(undefined);
    signOutSession.mockResolvedValue(undefined);
    signOutOtherSessions.mockResolvedValue(undefined);
  });

  it('TC_LOGIN_006: says how many devices are signed in, and lists them with this one first', async () => {
    render(<SignInSecurityPanel />);
    await settle(() => expect(screen.getByLabelText('Devices signed in')).toBeInTheDocument());

    const devices = within(screen.getByLabelText('Devices signed in')).getAllByRole('listitem');
    expect(devices[0]).toHaveTextContent('Chrome on Windows');
    expect(devices[0]).toHaveTextContent('This device');
    expect(devices[1]).toHaveTextContent('Safari on iPhone');
    expect(screen.getByText('2 of 3 devices signed in')).toBeInTheDocument();
  });

  it('never shows a session id or a full network address', async () => {
    render(<SignInSecurityPanel />);
    await settle(() => expect(screen.getByLabelText('Devices signed in')).toBeInTheDocument());
    // Only the shortened network the server sent.
    expect(screen.getAllByText(/203\.0\.113\.x network/).length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/198\.51\.100\.\d+/);
  });

  it('TC_LOGIN_009: ends one device on request', async () => {
    render(<SignInSecurityPanel />);
    await settle(() => expect(screen.getByLabelText('Devices signed in')).toBeInTheDocument());

    await userEvent.click(screen.getByRole('button', { name: 'Sign out Safari on iPhone' }));
    await settle(() => expect(signOutSession).toHaveBeenCalledWith('s-2'));
  });

  it('asks before signing out of every device', async () => {
    render(<SignInSecurityPanel />);
    await settle(() => expect(screen.getByLabelText('Devices signed in')).toBeInTheDocument());

    await userEvent.click(screen.getByRole('button', { name: 'Sign out of all devices' }));
    expect(screen.getByRole('alertdialog', { name: 'Sign out of all devices' })).toBeInTheDocument();
    expect(signOutOtherSessions).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Sign out everywhere' }));
    await settle(() => expect(signOutOtherSessions).toHaveBeenCalled());
  });

  it('TC_LOGIN_007: filters the recent sign-ins, and keeps a failed one marked as failed', async () => {
    render(<SignInSecurityPanel />);
    await settle(() => expect(screen.getByLabelText('Recent sign-ins')).toBeInTheDocument());
    const list = screen.getByLabelText('Recent sign-ins');
    expect(within(list).getByText('Failed')).toBeInTheDocument();
    expect(within(list).getByText('Signed in')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Failed' }));
    expect(within(list).queryByText('Signed in')).toBeNull();
    expect(within(list).getByText('Failed sign-in')).toBeInTheDocument();
  });

  it('offers "This was not me" on a sign-in, which opens the secure-my-account flow', async () => {
    render(<SignInSecurityPanel />);
    await settle(() => expect(screen.getByLabelText('Recent sign-ins')).toBeInTheDocument());

    await userEvent.click(screen.getByRole('button', { name: "This wasn't me" }));
    expect(screen.getByRole('dialog', { name: 'Secure my account' })).toBeInTheDocument();
  });

  it('TC_LOGIN_008: lists the trusted devices and forgets one on request', async () => {
    render(<SignInSecurityPanel />);
    await settle(() => expect(screen.getByLabelText('Remembered devices')).toBeInTheDocument());
    const list = screen.getByLabelText('Remembered devices');
    expect(within(list).getByText('Chrome on Windows')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Forget Chrome on Windows' }));
    await settle(() => expect(forgetTrustedDevice).toHaveBeenCalledWith('a'.repeat(64)));
  });

  it('says the security alerts are always on', async () => {
    render(<SignInSecurityPanel />);
    await settle(() => expect(screen.getByText('Always on')).toBeInTheDocument());
  });

  it('explains the session rules in plain words', async () => {
    render(<SignInSecurityPanel />);
    await settle(() => expect(screen.getByText('How sessions work')).toBeInTheDocument());
    expect(screen.getByText(/60 minutes without real activity/)).toBeInTheDocument();
    expect(screen.getByText(/never lasts longer than 30 days/)).toBeInTheDocument();
  });

  it('TC_SESS_012: warns when this sign-in is within a day of the 30-day limit', async () => {
    const now = new Date('2026-11-30T12:00:00.000Z').getTime();
    const dateNowSpy = jest.spyOn(Date, 'now').mockReturnValue(now);
    try {
      const createdAt = new Date(now - 29 * 24 * 60 * 60 * 1000 - 12 * 60 * 60 * 1000).toISOString();
      fetchSessions.mockResolvedValue([
        {
          id: 's-1',
          deviceId: 'd-1',
          device: 'Chrome on Windows',
          maskedIp: '203.0.113.x',
          createdAt,
          lastSeenAt: '2026-11-30T11:00:00.000Z',
          current: true,
        },
      ]);
      render(<SignInSecurityPanel />);
      await settle(() => expect(screen.getByText(/This sign-in ends in about/i)).toBeInTheDocument());
      expect(screen.getByText(/Sign in again then to keep it going/i)).toBeInTheDocument();
    } finally {
      dateNowSpy.mockRestore();
    }
  });
});
