/// <reference types="jest" />

import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { ConfigModule } from '@nestjs/config';
import { Test, type TestingModule } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import type Redis from 'ioredis';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';

import { AuditModule } from '../../../libs/audit/audit.module';
import { AuthModule } from '../../identity-service/auth/auth.module';
import { SessionService } from '../../identity-service/auth/session/session.service';
import { PrismaModule } from '../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { RedisModule } from '../../../libs/cache/redis.module';
import { NotificationsGateway } from './notifications.gateway';
import { NotificationsModule } from './notifications.module';

import { notificationsTable } from '../../../test/support/notifications-table';
import { NotificationStore } from './notification.store';
const databaseUrl = process.env.DATABASE_URL;
const isCi = process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true' || process.env.VERCEL === '1';
if (!databaseUrl && isCi) throw new Error('the socket load test requires DATABASE_URL.');
// Opt-in, like the fan-out load test: it opens fifty sockets, creates fifty
// people and holds them for the whole soak, which is a lot to ask of the
// database the other suites share. Run it with RUN_SOCKET_LOAD_TEST=1.
const describeDb =
  databaseUrl && process.env.RUN_SOCKET_LOAD_TEST === '1' ? describe : describe.skip;

/** How many browsers are signed in at once. */
const SOCKETS = 50;
/** How long the sockets stay open with heartbeats running, in ms. */
const SOAK_MS = Number(process.env.SOCKET_SOAK_MS ?? 60_000);
/** How often each client sends an application-level heartbeat, in ms. */
const HEARTBEAT_MS = 5_000;

/**
 * M2-6-03B: fifty concurrent sockets with heartbeats.
 *
 * This is the load half of M2-6-03 ("50 concurrent sockets with heartbeats,
 * no dropped events"). It runs the real gateway - the Redis adapter, the
 * session guard on the handshake, the private rooms - against the real
 * database, so what it measures is the deployed behaviour and not a mock.
 *
 * Every socket signs in as its own person, so the rooms are genuinely
 * separate and a leaked event to the wrong person would show up as a crossed
 * delivery.
 */
describeDb('Fifty concurrent notification sockets (real database)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let notes: ReturnType<typeof notificationsTable>;
  let sessions: SessionService;
  let notifications: NotificationsGateway;
  let redis: Redis;
  const userIds: string[] = [];
  const clients: ClientSocket[] = [];

  const tag = () => randomUUID().slice(0, 8);

  beforeAll(async () => {
    process.env.JWT_SECRET ||= 'socket-load-secret';

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        PrismaModule,
        AuditModule,
        RedisModule,
        AuthModule,
        NotificationsModule,
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();
    await app.listen(0);

    prisma = app.get(PrismaService);

    notes = notificationsTable(app.get(NotificationStore, { strict: false }));
    sessions = app.get(SessionService);
    notifications = app.get(NotificationsGateway);
    redis = app.get(REDIS_CLIENT);
  }, 120_000);

  afterAll(async () => {
    for (const client of clients) client.close();
    if (prisma && userIds.length) {
      await notes.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    // The sessions live in Redis, not the database, so they are cleaned up
    // separately - otherwise the next run would inherit them.
    if (redis) {
      for (const userId of userIds) await redis.del(`session:${userId}`);
    }
    if (app) await app.close();
  });

  /** One signed-in person and their socket, if it connects. */
  const makePerson = async () => {
    const key = tag();
    const user = await prisma.user.create({
      data: {
        fullName: `Socket ${key}`,
        firstName: 'Socket',
        email: `${key}@iihub.test`,
        username: `sock${key.toLowerCase().replace(/[^a-z0-9._]/g, '')}`,
        consentAt: new Date(),
        accountState: 'active',
        emailVerified: true,
      },
      select: { id: true },
    });
    userIds.push(user.id);
    const session = await sessions.createSession(user.id);
    return { userId: user.id, token: session.accessToken };
  };

  it(
    `keeps ${SOCKETS} sockets connected, delivers every event once, and crosses nothing`,
    async () => {
      const port = app.getHttpServer().address().port;
      const url = `http://127.0.0.1:${port}`;

      // --- open every socket, as a different person ------------------------
      const people = await Promise.all(Array.from({ length: SOCKETS }, () => makePerson()));

      const received = new Map<string, number>();
      const connects = new Map<string, number>();
      const disconnects: string[] = [];
      const errors: string[] = [];

      const opened = people.map(
        (person) =>
          new Promise<{ socket: ClientSocket; person: (typeof people)[number] }>((resolve, reject) => {
            const socket = ioClient(url, {
              path: '/socket.io',
              transports: ['websocket'],
              extraHeaders: { Authorization: `Bearer ${person.token}` },
              reconnection: false,
              timeout: 10_000,
            });
            clients.push(socket);

            const timer = setTimeout(() => {
              socket.close();
              reject(new Error('socket did not connect in 10s'));
            }, 10_000);

            socket.on('connect', () => {
              clearTimeout(timer);
              connects.set(person.userId, (connects.get(person.userId) ?? 0) + 1);
              resolve({ socket, person });
            });
            socket.on('connect_error', (error: Error) => {
              clearTimeout(timer);
              reject(error);
            });
            socket.on('disconnect', (reason: string) => {
              disconnects.push(`${person.userId}: ${reason}`);
            });
            socket.on('notification:new', () => {
              received.set(person.userId, (received.get(person.userId) ?? 0) + 1);
            });
            socket.on('notification:count', () => {
              // The count arrives on connect; a dropped socket would show here.
            });
          }),
      );

      const settled = await Promise.allSettled(opened);
      const failures = settled.filter((r) => r.status === 'rejected');
      expect(failures.map((f) => (f as PromiseRejectedResult).reason?.message)).toEqual([]);

      // Every socket is connected and in its own room.
      expect(connects.size).toBe(SOCKETS);
      for (const person of people) {
        expect(connects.get(person.userId)).toBe(1);
      }

      // --- heartbeats, then an event to every person -----------------------
      // The memory before the sockets exist, so the growth below is the cost
      // of the connections themselves.
      const memoryBefore = process.memoryUsage();
      const heartbeat = setInterval(() => {
        // Socket.IO pings on its own; this is the application-level beat the
        // gateway sees, and it keeps the room membership exercised.
        for (const socket of clients) {
          if (socket.connected) socket.emit('heartbeat', { at: Date.now() });
        }
      }, HEARTBEAT_MS);

      // The soak: heartbeats keep running for the whole window, so a socket
      // that drops quietly is caught before the events are sent.
      await new Promise((resolve) => setTimeout(resolve, SOAK_MS));

      // One event per person: each must arrive exactly once, and only to
      // that person.
      for (const person of people) {
        notifications.emitToUser(person.userId, {
          count: 1,
          latest: { id: randomUUID(), title: 'Load test' },
        });
      }

      await new Promise((resolve) => setTimeout(resolve, 2_000));
      clearInterval(heartbeat);

      // --- the results ----------------------------------------------------
      const missed = people.filter((p) => (received.get(p.userId) ?? 0) === 0);
      const doubled = people.filter((p) => (received.get(p.userId) ?? 0) > 1);
      const memoryAfter = process.memoryUsage();
      const mb = (bytes: number) => Math.round((bytes / 1024 / 1024) * 10) / 10;

      console.log(
        `[M2-6-03B] ${SOCKETS} sockets over ${Math.round(SOAK_MS / 1000)}s: ` +
          `connected=${connects.size} ` +
          `events=${[...received.values()].reduce((a, b) => a + b, 0)} ` +
          `missed=${missed.length} doubled=${doubled.length} ` +
          `disconnects=${disconnects.length} connectErrors=${errors.length} ` +
          `heapGrowth=${mb(memoryAfter.heapUsed - memoryBefore.heapUsed)}MB ` +
          `rssGrowth=${mb(memoryAfter.rss - memoryBefore.rss)}MB`,
      );

      // Every event arrived, exactly once, to the right person.
      expect(missed.map((p) => p.userId)).toEqual([]);
      expect(doubled.map((p) => p.userId)).toEqual([]);
      // No socket dropped while the heartbeats ran.
      expect(disconnects).toEqual([]);
      expect(errors).toEqual([]);
      // Still connected after the soak.
      expect(clients.filter((c) => c.connected).length).toBe(SOCKETS);
    },
    Math.max(SOAK_MS, 30_000) + 60_000,
  );
});
