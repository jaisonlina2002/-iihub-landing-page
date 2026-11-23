// Placeholder until the product decides team roles (organisations have one admin today).
export type InviteRole = 'admin' | 'member';

export type InvitationStatus = 'pending' | 'revoked' | 'accepted';

export interface Invitation {
  id: string;
  email: string;
  role: InviteRole;
  status: InvitationStatus;
  invitedAt: string;
}

const KEY = 'iihub.mock.invitations';

function read(): Invitation[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Invitation[]) : [];
  } catch {
    return [];
  }
}

function write(list: Invitation[]): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(KEY, JSON.stringify(list));
}

function newId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

// Preview mock (browser storage only). When the backend is ready, only these functions change to API calls.
export async function listInvitations(): Promise<Invitation[]> {
  return read().filter((i) => i.status === 'pending');
}

export async function sendInvitation(email: string, role: InviteRole): Promise<Invitation> {
  const list = read();
  if (list.some((i) => i.status === 'pending' && i.email === email)) {
    throw new Error('This email already has a pending invitation.');
  }
  const inv: Invitation = {
    id: newId(),
    email,
    role,
    status: 'pending',
    invitedAt: new Date().toISOString(),
  };
  write([inv, ...list]);
  return inv;
}

export async function revokeInvitation(id: string): Promise<void> {
  const updated: Invitation[] = read().map((i) =>
    i.id === id ? { ...i, status: 'revoked' } : i,
  );
  write(updated);
}

export async function getInvitationByToken(token: string): Promise<Invitation | null> {
  // Mock: the token is the invitation id. The real token will be a random single-use secret (see docs/api/invites-api-contract.md).
  return read().find((i) => i.id === token && i.status === 'pending') ?? null;
}

export async function acceptInvitation(token: string): Promise<void> {
  const list = read();
  if (!list.some((i) => i.id === token && i.status === 'pending')) {
    throw new Error('This invitation is no longer valid.');
  }
  const updated: Invitation[] = list.map((i) =>
    i.id === token ? { ...i, status: 'accepted' } : i,
  );
  write(updated);
}