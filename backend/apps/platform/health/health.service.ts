import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import * as net from 'net';

export interface HealthCheckResult {
  status: 'up' | 'down';
  latencyMs?: number;
  error?: string;
}

@Injectable()
export class HealthService {
  constructor(private readonly prisma: PrismaService) {}

  async checkPostgres(): Promise<HealthCheckResult> {
    const start = Date.now();
    try {
      // Tagged template, not $queryRawUnsafe: same constant SQL, but it keeps
      // the Unsafe-string escape hatch out of production code by construction.
      await this.prisma.$queryRaw`SELECT 1`;
      return { status: 'up', latencyMs: Date.now() - start };
    } catch (e) {
      return {
        status: 'down',
        latencyMs: Date.now() - start,
        error: (e as Error).message,
      };
    }
  }

  async checkRedis(): Promise<HealthCheckResult> {
    const host = process.env.REDIS_HOST || 'localhost';
    const port = Number(process.env.REDIS_PORT || 6379);
    return this.tcpProbe(host, port, 'PING\r\n');
  }

  async checkMongo(): Promise<HealthCheckResult> {
    const host = process.env.MONGO_HOST || 'localhost';
    const port = Number(process.env.MONGO_PORT || 27017);
    return this.tcpProbe(host, port);
  }

  async checkAll() {
    const [postgresql, redis, mongodb] = await Promise.all([
      this.checkPostgres(),
      this.checkRedis(),
      this.checkMongo(),
    ]);
    const allUp = [postgresql, redis, mongodb].every((c) => c.status === 'up');
    return {
      service: 'backend',
      status: allUp ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      checks: { postgresql, redis, mongodb },
    };
  }

  private tcpProbe(
    host: string,
    port: number,
    send?: string,
  ): Promise<HealthCheckResult> {
    return new Promise((resolve) => {
      const start = Date.now();
      const socket = new net.Socket();
      let settled = false;
      const done = (result: HealthCheckResult) => {
        if (settled) return;
        settled = true;
        socket.destroy();
        resolve(result);
      };
      socket.setTimeout(2000);
      socket.once('connect', () => {
        if (send) socket.write(send);
        else done({ status: 'up', latencyMs: Date.now() - start });
      });
      socket.once('data', () => {
        done({ status: 'up', latencyMs: Date.now() - start });
      });
      socket.once('timeout', () =>
        done({
          status: 'down',
          latencyMs: Date.now() - start,
          error: 'timeout after 2000ms',
        }),
      );
      socket.once('error', (err) =>
        done({
          status: 'down',
          latencyMs: Date.now() - start,
          error: (err as Error).message,
        }),
      );
      socket.connect(port, host);
    });
  }
}
