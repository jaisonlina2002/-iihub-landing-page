import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { SessionsCard } from './SessionsCard';

const fetchSessions = jest.fn();
const fetchLoginActivity = jest.fn();
const signOutSession = jest.fn();
const signOutOtherSessions = jest.fn();

jest.mock('@/features/identity/api/loginActivity', () => ({
  fetchSessions: (...a: unknown[]) => fetchSessions(...a),
  fetchLoginActivity: (...a: unknown[]) => fetchLoginActivity(...a),
  signOutSession: (...a: unknown[]) => signOutSession(...a),
  signOutOtherSessions: (...a: unknown[]) => signOutOtherSessions(...a),
  SESSION_POLICY: { maxDevices: 3, idleMinutes: 60, lifetimeDays: 30, rememberedDays: 30 },
}));

const signOutOrg = jest.fn();
jest.mock('@/features/organization/api/orgProfile', () => ({ signOutOrg: (...a: unknown[]) => signOutOrg(...a) }));
const push = jest.fn();
const replace = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ push, replace }) }));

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
    signOutOrg.mockReset().mockResolvedValue(undefined);
    push.mockReset();
    replace.mockReset();
  });

  it('lists every device, this one first and marked Current, with the masked network only', async () => {
    render(<SessionsCard />);
    await waitFor(() => expect(screen.getByText('Safari on iPhone')).toBeInTheDocument());

    const devices = within(screen.getByRole('table', { name: 'Devices signed in' })).getAllByRole('row').slice(1);
    expect(devices).toHaveLength(2);
    expect(devices[0]).toHaveTextContent('Chrome on Windows');
    expect(devices[0]).toHaveTextContent('Current');
    expect(devices[0]).toHaveTextContent('Active now');
    expect(devices[1]).toHaveTextContent('Safari on iPhone');
    expect(devices[1]).toHaveTextContent('198.51.100.x network');
    expect(screen.getByText('2 of 3 devices')).toBeInTheDocument();
    expect(screen.queryByText(/203\.0\.113\.42/)).toBeNull();
  });

  it('gives every device a menu with Terminate; on this device it is an ordinary sign-out', async () => {
    render(<SessionsCard />);
    await waitFor(() => expect(screen.getByText('Safari on iPhone')).toBeInTheDocument());

    await userEvent.click(screen.getByRole('button', { name: 'Options for Safari on iPhone' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Terminate' }));
    await waitFor(() => expect(signOutSession).toHaveBeenCalledWith('s-2'));
    expect(replace).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Options for this device' }));
    expect(screen.queryByRole('menuitem', { name: "This wasn't me" })).toBeNull();
    await userEvent.click(screen.getByRole('menuitem', { name: 'Terminate' }));
    await waitFor(() => expect(signOutOrg).toHaveBeenCalled());
    expect(replace).toHaveBeenCalledWith('/login');
  });

  it("signs a device out and points to the password on \"This wasn't me\"", async () => {
    const target = document.createElement('div');
    target.id = 'password-security';
    target.scrollIntoView = jest.fn();
    document.body.appendChild(target);
    render(<SessionsCard />);
    await waitFor(() => expect(screen.getByText('Safari on iPhone')).toBeInTheDocument());

    await userEvent.click(screen.getByRole('button', { name: 'Options for Safari on iPhone' }));
    await userEvent.click(screen.getByRole('menuitem', { name: "This wasn't me" }));
    await waitFor(() => expect(signOutSession).toHaveBeenCalledWith('s-2'));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Change your password now'));
    expect(target.scrollIntoView).toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    target.remove();
  });

  it('signs out of all devices only after asking, this one included', async () => {
    render(<SessionsCard />);
    await waitFor(() => expect(screen.getByText('Safari on iPhone')).toBeInTheDocument());

    await userEvent.click(screen.getByRole('button', { name: 'Sign out of all devices' }));
    expect(signOutOtherSessions).not.toHaveBeenCalled();
    const ask = screen.getByRole('alertdialog', { name: 'Sign out of all devices' });
    await userEvent.click(within(ask).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Sign out of all devices' }));
    await userEvent.click(screen.getByRole('button', { name: 'Sign out everywhere' }));
    await waitFor(() => expect(signOutOtherSessions).toHaveBeenCalled());
    await waitFor(() => expect(signOutOrg).toHaveBeenCalled());
    expect(replace).toHaveBeenCalledWith('/login');
  });

  it('shows failed sign-ins as well as successful ones', async () => {
    render(<SessionsCard />);
    await waitFor(() => expect(screen.getByText(/Failed sign-in/)).toBeInTheDocument());
    const items = within(screen.getByRole('list', { name: 'Recent sign-ins' })).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Failed sign-in · Firefox on Linux');
    // A successful sign-in is just the device, place and time.
    expect(items[1]).toHaveTextContent('Chrome on Windows · 203.0.113.x network');
    expect(items[1]).not.toHaveTextContent('Failed');
  });

  it('shows the latest three sign-ins, the rest on request, and says when a failure is further down', async () => {
    const many = Array.from({ length: 6 }, (_, i) => ({
      id: `m-${i}`,
      result: i === 5 ? 'failure' : 'success',
      action: i === 5 ? 'login_failed' : 'login',
      device: 'Chrome on Windows',
      maskedIp: '203.0.113.x',
      at: `2026-11-1${i}T08:00:00.000Z`,
    }));
    fetchLoginActivity.mockResolvedValue(many);
    render(<SessionsCard />);

    const toggle = await screen.findByRole('button', { name: 'Show all (6)' });
    const list = () => within(screen.getByRole('list', { name: 'Recent sign-ins' })).getAllByRole('listitem');
    expect(list()).toHaveLength(3);
    expect(screen.getByText('1 more failed attempt below.')).toBeInTheDocument();

    await userEvent.click(toggle);
    expect(list()).toHaveLength(6);
    expect(screen.queryByText(/more failed attempt/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Show less' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('picks the icon from the kind of device', async () => {
    const { deviceIcon } = await import('./SessionsCard');
    const lucide = await import('lucide-react');
    expect(deviceIcon('Safari on iPhone')).toBe(lucide.Smartphone);
    expect(deviceIcon('Chrome on Android')).toBe(lucide.Smartphone);
    expect(deviceIcon('Safari on iPad')).toBe(lucide.Tablet);
    expect(deviceIcon('Safari on macOS')).toBe(lucide.Laptop);
    expect(deviceIcon('Chrome on Windows')).toBe(lucide.Monitor);
    expect(deviceIcon('Firefox on Linux')).toBe(lucide.Monitor);
    expect(deviceIcon('Unknown device')).toBe(lucide.MonitorSmartphone);
  });

  it('says what went wrong when the sessions cannot be read', async () => {
    fetchSessions.mockRejectedValue(new Error('Network down'));
    render(<SessionsCard />);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Network down'));
  });
  it('TC_LOGIN_005: shows the city of each device and sign-in when the server knows it, with the network as a tooltip', async () => {
    fetchSessions.mockResolvedValue([
      { ...SESSIONS[0], location: 'Chennai, Tamil Nadu, IN' },
      { ...SESSIONS[1], location: null },
    ]);
    fetchLoginActivity.mockResolvedValue([{ ...EVENTS[0], location: 'Pune, Maharashtra, IN' }, EVENTS[1]]);
    render(<SessionsCard />);
    // The Location column and the phone fold both carry it (only one is ever visible).
    await waitFor(() => expect(screen.getAllByText('Chennai, Tamil Nadu, IN').length).toBeGreaterThan(0));

    expect(screen.getAllByText('Chennai, Tamil Nadu, IN')[0]).toHaveAttribute('title', '203.0.113.x network');
    // No city known: the network instead.
    const devices = within(screen.getByRole('table', { name: 'Devices signed in' })).getAllByRole('row').slice(1);
    expect(devices[1]).toHaveTextContent('198.51.100.x network');
    expect(screen.getAllByText('Pune, Maharashtra, IN').length).toBeGreaterThan(0);
    // The DB-IP credit lives in the privacy notice, not on this screen.
    expect(screen.queryByText(/DB-IP/)).toBeNull();
  });
});
