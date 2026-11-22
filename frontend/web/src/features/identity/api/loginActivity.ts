/**
 * Where the signed-in person is signed in, and how they got there
 * (M2-6-12A, M2-6-12B).
 *
 * The network is already masked by the server (an IPv4 /24, an IPv6 /48), so
 * nothing here can reveal a single address. The device is a browser and an
 * operating-system family, with no version.
 */

import { apiClient } from '../../../shared/api-client/client';

/**
 * The session rules the server enforces (backend
 * session.constants.ts), shown to the person in Settings → Active sessions.
 * Keep the two in step.
 */
export const SESSION_POLICY = {
  /** MAX_SESSIONS_PER_USER: a further sign-in ends the oldest session. */
  maxDevices: 3,
  /** SESSION_IDLE_TIMEOUT_SECONDS / 60. */
  idleMinutes: 60,
  /** SESSION_ABSOLUTE_LIFETIME_SECONDS / 86400. */
  lifetimeDays: 30,
  /** TRUSTED_DEVICE_LIFETIME_SECONDS / 86400. */
  rememberedDays: 30,
} as const;

export interface SessionView {
  id: string;
  deviceId: string | null;
  /** "Chrome on Windows". */
  device: string;
  /** "203.0.113.x" - a masked network, never a full address. */
  maskedIp: string | null;
  /** "Chennai, Tamil Nadu, IN", from the masked network on the server; null when unknown. */
  location?: string | null;
  createdAt: string;
  lastSeenAt: string;
  /** True for the session making the request. */
  current: boolean;
}

export interface SignInEvent {
  id: string;
  /** success | failure */
  result: string;
  /** login | login_failed | login_otp_issued */
  action: string;
  device: string;
  maskedIp: string | null;
  location?: string | null;
  at: string;
}

/** The person's live sessions. */
export async function fetchSessions(): Promise<SessionView[]> {
  const { data } = await apiClient.get<SessionView[]>('/api/account/sessions');
  return Array.isArray(data) ? data : [];
}

/** Ends one session. Its token stops working at once. */
export async function signOutSession(sessionId: string): Promise<void> {
  await apiClient.delete(`/api/account/sessions/${encodeURIComponent(sessionId)}`);
}

/** Ends every session except the one making the request. */
export async function signOutOtherSessions(): Promise<number> {
  const { data } = await apiClient.delete<{ revoked?: number }>('/api/account/sessions');
  return typeof data?.revoked === 'number' ? data.revoked : 0;
}

/** The person's recent sign-ins, newest first. */
export async function fetchLoginActivity(): Promise<SignInEvent[]> {
  const { data } = await apiClient.get<SignInEvent[]>('/api/account/login-activity');
  return Array.isArray(data) ? data : [];
}

/** A device this person remembered ("Don't ask for a code for 30 days"). */
export interface TrustedDeviceView {
  /** Names the device so it can be forgotten; never a token. */
  id: string;
  /** "Chrome on Windows". */
  device: string;
  /** When the device was remembered. */
  trustedAt: string | null;
}

/** The remembered devices, newest first. */
export async function fetchTrustedDevices(): Promise<TrustedDeviceView[]> {
  const { data } = await apiClient.get<{ devices?: TrustedDeviceView[] }>('/api/account/trusted-devices');
  return Array.isArray(data?.devices) ? data.devices : [];
}

/** Forgets one remembered device; the next sign-in there asks for the code again. */
export async function forgetTrustedDevice(id: string): Promise<void> {
  await apiClient.delete(`/api/account/trusted-devices/${encodeURIComponent(id)}`);
}

/** Forgets every remembered device. */
export async function forgetTrustedDevices(): Promise<void> {
  await apiClient.delete('/api/account/trusted-devices');
}
