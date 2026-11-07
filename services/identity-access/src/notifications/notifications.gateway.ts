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
import { REDIS_CLIENT } from '../redis/redis.constants';
import { NotificationCacheService } from './notification-cache.service';

@WebSocketGateway({
  path: '/socket.io',
  transports: ['websocket', 'polling'],
  cors: {
    origin: true,
    credentials: true,
  },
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

  private async authenticate(client: Socket): Promise<string | null> {
    const [scheme, bearer] = (client.handshake.headers.authorization ?? '').split(' ');
    const cookieToken =
      parseCookies(client.handshake.headers.cookie)[ACCESS_TOKEN_COOKIE];
    const accessToken = scheme === 'Bearer' && bearer ? bearer : cookieToken;

    if (!accessToken) return null;

    try {
      const principal = await this.sessions.authenticate(accessToken);
      return principal.userId;
    } catch {
      return null;
    }
  }
}
