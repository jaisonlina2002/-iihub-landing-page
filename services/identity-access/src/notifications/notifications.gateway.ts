import type { IncomingMessage } from 'node:http';

import { Inject, Injectable } from '@nestjs/common';
import {
  OnGatewayConnection,
  OnGatewayInit,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { createAdapter } from '@socket.io/redis-adapter';
import type { Server, Socket } from 'socket.io';
import Redis from 'ioredis';

import {
  ACCESS_TOKEN_COOKIE,
  parseCookies,
} from '../auth/session/cookie.util';
import { SessionService } from '../auth/session/session.service';
import { isOriginAllowed } from '../common/cors-origins';
import { REDIS_CLIENT } from '../redis/redis.constants';
import { NotificationCacheService } from './notification-cache.service';

/**
 * Origins are checked twice. `cors` covers the HTTP long-polling transport,
 * which browsers treat like any cross-origin request. `allowRequest` covers the
 * WebSocket upgrade, which CORS does not apply to at all: without it any site
 * could open a socket and the browser would attach the session cookie for any
 * *.i2hub.in page (same-site). Same allowlist as the REST API (CORS_ORIGINS).
 */
@WebSocketGateway({
  path: '/socket.io',
  transports: ['websocket', 'polling'],
  cors: {
    origin: (origin: string | undefined, callback: (error: Error | null, allow?: boolean) => void) =>
      callback(null, isOriginAllowed(origin)),
    credentials: true,
  },
  allowRequest: (request: IncomingMessage, callback: (error: string | null | undefined, success: boolean) => void) =>
    callback(null, isOriginAllowed(request.headers.origin)),
})
@Injectable()
export class NotificationsGateway implements OnGatewayInit, OnGatewayConnection {
  @WebSocketServer()
  server!: Server;

  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    private readonly sessions: SessionService,
    private readonly cache: NotificationCacheService,
  ) {}

  async afterInit() {
    const pub = this.redis.duplicate();
    const sub = this.redis.duplicate();
    await this.server.adapter(createAdapter(pub, sub));
  }

  async handleConnection(client: Socket) {
    const userId = await this.authenticate(client);
    if (!userId) {
      client.disconnect(true);
      return;
    }

    client.data.userId = userId;
    await client.join(`notif:${userId}`);
    // A fresh connection (a page load) re-checks the real count.
    const count = await this.cache.refreshUnreadCount(userId);
    client.emit('notification:count', { count });
  }

  emitToUser(userId: string, payload: unknown) {
    this.server?.to(`notif:${userId}`).emit('notification:new', payload);
  }

  /**
   * Emits only to sockets connected to THIS instance. For signals every
   * instance receives on its own (Postgres NOTIFY): going through the Redis
   * adapter would deliver the same event once per instance.
   */
  emitLocalToUser(userId: string, event: string, payload: unknown) {
    this.server?.local.to(`notif:${userId}`).emit(event, payload);
  }

  private async authenticate(client: Socket): Promise<string | null> {
    const [scheme, bearer] = (client.handshake.headers.authorization ?? '').split(' ');
    const cookieToken =
      parseCookies(client.handshake.headers.cookie)[ACCESS_TOKEN_COOKIE];
    const accessToken = scheme === 'Bearer' && bearer ? bearer : cookieToken;

    if (!accessToken) return null;

    try {
      // A BACKGROUND check (M2-6-16A): the socket's handshake and its
      // reconnects are not user actions. The browser reports real activity
      // itself, so a socket that stays connected - or keeps reconnecting -
      // can never be what keeps an idle session alive.
      const principal = await this.sessions.authenticate(accessToken, false);
      return principal.userId;
    } catch {
      return null;
    }
  }
}
