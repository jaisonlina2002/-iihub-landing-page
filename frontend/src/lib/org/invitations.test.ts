/** @jest-environment jsdom */

import {
  acceptInvitation,
  getInvitationByToken,
  listInvitations,
  revokeInvitation,
  sendInvitation,
} from './invitations';

describe('invitations mock', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('starts with no pending invitations', async () => {
    expect(await listInvitations()).toEqual([]);
  });

  it('sends an invitation and lists it as pending', async () => {
    const inv = await sendInvitation('a@example.com', 'member');
    expect(inv.status).toBe('pending');
    const list = await listInvitations();
    expect(list).toHaveLength(1);
    expect(list[0].email).toBe('a@example.com');
    expect(list[0].role).toBe('member');
  });

  it('rejects a duplicate pending invitation for the same email', async () => {
    await sendInvitation('a@example.com', 'member');
    await expect(sendInvitation('a@example.com', 'admin')).rejects.toThrow(
      'already has a pending invitation',
    );
  });

  it('removes a revoked invitation from the pending list', async () => {
    const inv = await sendInvitation('a@example.com', 'member');
    await revokeInvitation(inv.id);
    expect(await listInvitations()).toEqual([]);
  });

  it('finds a pending invitation by its token', async () => {
    const inv = await sendInvitation('a@example.com', 'admin');
    const found = await getInvitationByToken(inv.id);
    expect(found?.email).toBe('a@example.com');
    expect(await getInvitationByToken('does-not-exist')).toBeNull();
  });

  it('accepts an invitation once, then the link is no longer valid', async () => {
    const inv = await sendInvitation('a@example.com', 'member');
    await acceptInvitation(inv.id);
    expect(await getInvitationByToken(inv.id)).toBeNull();
    await expect(acceptInvitation(inv.id)).rejects.toThrow('no longer valid');
  });

  it('does not accept a revoked invitation', async () => {
    const inv = await sendInvitation('a@example.com', 'member');
    await revokeInvitation(inv.id);
    await expect(acceptInvitation(inv.id)).rejects.toThrow('no longer valid');
  });
});