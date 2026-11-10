import { afterEach, jest } from '@jest/globals';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';
import type { Response } from 'express';

type HealthReport = Awaited<ReturnType<HealthService['checkAll']>>;

describe('HealthController', () => {
  const healthService = {
    checkAll: jest.fn<() => Promise<HealthReport>>(),
  };
  const controller = new HealthController(
    healthService as unknown as HealthService,
  );
  const res = () => ({ statusCode: 200 }) as unknown as Response;
  const up = { status: 'up' as const, latencyMs: 3 };
  const report = (status: 'ok' | 'degraded'): HealthReport => ({
    service: 'identity-access',
    status,
    timestamp: '2026-11-10T00:00:00.000Z',
    checks: {
      postgresql: up,
      redis: status === 'ok' ? up : { status: 'down', latencyMs: 2000, error: 'connect ECONNREFUSED 10.0.0.5:6379' },
      mongodb: up,
    },
  });
  const nodeEnv = process.env.NODE_ENV;
  afterEach(() => {
    process.env.NODE_ENV = nodeEnv;
  });

  it('returns the full report with 200 when all checks are up (development)', async () => {
    process.env.NODE_ENV = 'development';
    healthService.checkAll.mockResolvedValue(report('ok'));
    const r = res();
    await expect(controller.check(r)).resolves.toEqual(report('ok'));
    expect(r.statusCode).toBe(200);
  });

  it('sets 503 when any check is down', async () => {
    healthService.checkAll.mockResolvedValue(report('degraded'));
    const r = res();
    await controller.check(r);
    expect(r.statusCode).toBe(503);
  });

  it('in production says only whether it is up: no databases, latencies or error text', async () => {
    process.env.NODE_ENV = 'production';
    healthService.checkAll.mockResolvedValue(report('ok'));
    const body = await controller.check(res());
    expect(body).toEqual({ service: 'identity-access', status: 'ok', timestamp: '2026-11-10T00:00:00.000Z' });
    expect(JSON.stringify(body)).not.toMatch(/postgres|redis|mongo|latency/i);
  });

  it('in production a degraded service still answers 503 without saying which dependency failed', async () => {
    process.env.NODE_ENV = 'production';
    healthService.checkAll.mockResolvedValue(report('degraded'));
    const r = res();
    const body = await controller.check(r);
    expect(r.statusCode).toBe(503);
    expect(body).toEqual({ service: 'identity-access', status: 'degraded', timestamp: '2026-11-10T00:00:00.000Z' });
    expect(JSON.stringify(body)).not.toMatch(/ECONNREFUSED|10\.0\.0\.5|redis/i);
  });
});
