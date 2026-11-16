import { jest } from '@jest/globals';

import { NotificationsGateway } from './notifications.gateway';

/**
 * TC_NOTIF_004 (backend half): the WebSocket gateway accepts a Bearer token
 * (and the access cookie), joins the person to a private room, and pushes
 * 'notification:new' / 'notification:count' to that room only. The live <1 s
 * timing is verified on staging (D.2); this covers the push path itself.
 */
describe('NotificationsGateway', () => {
  const userId = '11111111-1111-4111-8111-111111111111';
  const redis = { duplicate: jest.fn(() => ({})), eval: jest.fn(async () => 1) };
  const sessions = { authenticate: jest.fn(async (token: string) => {
    if (token === 'good-token') return { userId, sessionId: 's1' };
    throw new Error('nope');
  }) };
  const cache = { refreshUnreadCount: jest.fn(async () => 1) };

  const makeGateway = () => {
    const gateway = new NotificationsGateway(redis as never, sessions as never, cache as never);
    const serverEmit = jest.fn();
    gateway.server = { to: jest.fn(() => ({ emit: serverEmit })) } as never;
    return { gateway, serverEmit };
  };

  // A fake socket. Kept typed so the assertions below can read it; handed to the gateway as the real type.
  const client = (headers: Record<string, string>) => ({
    handshake: { headers },
    data: {} as Record<string, unknown>,
    join: jest.fn(async () => undefined),
    emit: jest.fn(),
    disconnect: jest.fn(),
  });

  it('accepts a Bearer token, joins the private room, and sends the count', async () => {
    const { gateway } = makeGateway();
    const c = client({ authorization: 'Bearer good-token' });
    await gateway.handleConnection(c as never);
    expect(c.join).toHaveBeenCalledWith(`notif:${userId}`);
    expect(c.join).toHaveBeenCalledWith('session:s1');
    expect(c.emit).toHaveBeenCalledWith('notification:count', { count: 1 });
    expect(c.data.userId).toBe(userId);
  });

  it('accepts the access cookie as well', async () => {
    const { gateway } = makeGateway();
    const c = client({ cookie: 'i2hub_at=good-token; other=1' });
    await gateway.handleConnection(c as never);
    expect(c.join).toHaveBeenCalledWith(`notif:${userId}`);
  });

  it('rejects a bad or missing token with a disconnect', async () => {
    const { gateway } = makeGateway();
    const bad = client({ authorization: 'Bearer bad-token' });
    await gateway.handleConnection(bad as never);
    expect(bad.disconnect).toHaveBeenCalledWith(true);
    const none = client({});
    await gateway.handleConnection(none as never);
    expect(none.disconnect).toHaveBeenCalledWith(true);
  });

  it('pushes notification:new into the person room only', async () => {
    const { gateway, serverEmit } = makeGateway();
    const payload = { count: 2, latest: { id: 'n1' } };
    gateway.emitToUser(userId, payload);
    expect(gateway.server.to).toHaveBeenCalledWith(`notif:${userId}`);
    expect(serverEmit).toHaveBeenCalledWith('notification:new', payload);
  });

  describe('a session ended from another device', () => {
    const makeLocal = () => {
      const emit = jest.fn();
      const disconnectSockets = jest.fn();
      const local = { to: jest.fn(() => ({ emit })), in: jest.fn(() => ({ disconnectSockets })) };
      const { gateway } = makeGateway();
      gateway.server = { local } as never;
      return { gateway, local, emit, disconnectSockets };
    };

    it('tells only that session to sign out, then drops its sockets', () => {
      const { gateway, local, emit, disconnectSockets } = makeLocal();
      gateway.endSessions(JSON.stringify({ userId, sessionIds: ['s2'] }));
      expect(local.to).toHaveBeenCalledWith(['session:s2']);
      expect(emit).toHaveBeenCalledWith('session:ended', {});
      expect(local.in).toHaveBeenCalledWith(['session:s2']);
      expect(disconnectSockets).toHaveBeenCalledWith(true);
    });

    it('signs every device of the person out when all sessions ended', () => {
      const { gateway, local } = makeLocal();
      gateway.endSessions(JSON.stringify({ userId, sessionIds: null }));
      expect(local.to).toHaveBeenCalledWith([`notif:${userId}`]);
    });

    it('ignores a malformed message', () => {
      const { gateway, local } = makeLocal();
      gateway.endSessions('not json');
      gateway.endSessions(JSON.stringify({ sessionIds: ['s2'] }));
      gateway.endSessions(JSON.stringify({ userId, sessionIds: [] }));
      expect(local.to).not.toHaveBeenCalled();
    });
  });
});
