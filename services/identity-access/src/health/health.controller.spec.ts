import { jest } from '@jest/globals';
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

  it('returns report with 200 when all checks up', async () => {
    const report = {
      service: 'identity-access',
      status: 'ok',
      timestamp: '',
      checks: {} as HealthReport['checks'],
    };
    healthService.checkAll.mockResolvedValue(report);
    const r = res();
    await expect(controller.check(r)).resolves.toEqual(report);
    expect(r.statusCode).toBe(200);
  });

  it('sets 503 when any check down', async () => {
    const report = {
      service: 'identity-access',
      status: 'degraded',
      timestamp: '',
      checks: {} as HealthReport['checks'],
    };
    healthService.checkAll.mockResolvedValue(report);
    const r = res();
    await controller.check(r);
    expect(r.statusCode).toBe(503);
  });
});
