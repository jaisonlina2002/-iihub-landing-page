import type { IncomingMessage } from 'node:http';

import { Inject, Injectable, Optional } from '@nestjs/common';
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
} from '../../identity-service/auth/session/cookie.util';
import { SESSION_ENDED_CHANNEL, type SessionEndedMessage } from '../../identity-service/auth/session/session.constants';
import { SessionService } from '../../identity-service/auth/session/session.service';
import type { SessionPrincipal } from '../../identity-service/auth/session/session.types';
import { isOriginAllowed } from '../../../libs/common/cors-origins';
import { MEDIA_URL_SIGNER, type MediaUrlSigner } from '../../media-service/media-store/media-url-signer';
import { signMediaUrlsIn } from '../../media-service/media-store/sign-media-urls.interceptor';
import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { watchRedisErrors } from '../../../libs/cache/redis.provider';
import { NotificationCacheService } from './notification-cache.service';

/** What the browser hears when its session was ended elsewhere; it then goes to sign-in. */
export const SESSION_ENDED_EVENT = 'session:ended';

/** One room per session, so a single device can be signed out. */
const sessionRoom = (sessionId: string): string => `session:${sessionId}`;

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
    // Image links in live messages get the same expiring signature as in HTTP
    // responses. Optional only for older unit tests.
    @Optional() @Inject(MEDIA_URL_SIGNER) private readonly signer?: MediaUrlSigner,
  ) {}

  /** Every payload that leaves over the socket: our image links signed. */
  private signed(payload: unknown): unknown {
    return this.signer ? signMediaUrlsIn(this.signer, payload) : payload;
  }

  async afterInit() {
    // duplicate() does not copy the error listener: add one to each copy.
    const pub = watchRedisErrors(this.redis.duplicate(), 'socket-pub');
    const sub = watchRedisErrors(this.redis.duplicate(), 'socket-sub');
    await this.server.adapter(createAdapter(pub, sub));

    // Sessions ended on purpose (Terminate, sign out everywhere, password reset,
    // eviction): every instance hears it and signs its own sockets for them out.
    const ended = watchRedisErrors(this.redis.duplicate(), 'session-ended');
    ended.on('message', (channel: string, raw: string) => {
      if (channel === SESSION_ENDED_CHANNEL) this.endSessions(raw);
    });
    await ended.subscribe(SESSION_ENDED_CHANNEL);
  }

  async handleConnection(client: Socket) {
    const principal = await this.authenticate(client);
    if (!principal) {
      client.disconnect(true);
      return;
    }
    const { userId, sessionId } = principal;

    client.data.userId = userId;
    await client.join(`notif:${userId}`);
    // So this one session can be told it ended (endSessions).
    await client.join(sessionRoom(sessionId));
    // A fresh connection (a page load) re-checks the real count.
    const count = await this.cache.refreshUnreadCount(userId);
    client.emit('notification:count', { count });
  }

  emitToUser(userId: string, payload: unknown) {
    this.server?.to(`notif:${userId}`).emit('notification:new', this.signed(payload));
  }

  /**
   * A named event to every tab of one person, through the Redis adapter (so
   * whichever instance holds their socket delivers it). Messaging uses this
   * for its live events (chat:*): the database is written first, this is only
   * the fan-out.
   */
  emitEvent(userId: string, event: string, payload: unknown) {
    this.server?.to(`notif:${userId}`).emit(event, this.signed(payload));
  }

  /**
   * Emits only to sockets connected to THIS instance. For signals every
   * instance receives on its own (Postgres NOTIFY): going through the Redis
   * adapter would deliver the same event once per instance.
   */
  emitLocalToUser(userId: string, event: string, payload: unknown) {
    this.server?.local.to(`notif:${userId}`).emit(event, this.signed(payload));
  }

  /**
   * A SESSION_ENDED_CHANNEL message: tells the browser of each ended session to
   * sign out (`session:ended`), then drops its sockets. LOCAL only, because every
   * instance receives the message itself. Public for tests.
   */
  endSessions(raw: string): void {
    let message: SessionEndedMessage;
    try {
      message = JSON.parse(raw) as SessionEndedMessage;
    } catch {
      return;
    }
    if (!message || typeof message.userId !== 'string') return;
    const rooms = Array.isArray(message.sessionIds)
      ? message.sessionIds.filter((id) => typeof id === 'string').map(sessionRoom)
      : [`notif:${message.userId}`];
    if (rooms.length === 0) return;
    const local = this.server?.local;
    if (!local) return;
    local.to(rooms).emit(SESSION_ENDED_EVENT, {});
    local.in(rooms).disconnectSockets(true);
  }

  private async authenticate(client: Socket): Promise<SessionPrincipal | null> {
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
      return await this.sessions.authenticate(accessToken, false);
    } catch {
      return null;
    }
  }
}
