import { describe, expect, it, jest, beforeEach, afterEach } from '@jest/globals';

import { Logger } from '@nestjs/common';

import {
  DEVICE_SWEEP_INTERVAL_MS,
  DeviceRetentionService,
  SESSION_HISTORY_RETENTION_DAYS,
} from './device-retention.service';

describe('DeviceRetentionService', () => {
  const originalNodeEnv = process.env.NODE_ENV;

  beforeEach(() => {
    jest.restoreAllMocks();
  });

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
    jest.useRealTimers();
  });

  const make = (opts?: { sweepDevices?: (now?: Date) => Promise<number>; deleteMany?: (args: any) => Promise<{ count: number }> }) => {
    const sweepDevices = jest.fn<(now?: Date) => Promise<number>>(opts?.sweepDevices ?? (async () => 0));
    const deleteMany = jest.fn<(args: any) => Promise<{ count: number }>>(opts?.deleteMany ?? (async () => ({ count: 0 })));
    const devices = { sweepDevices } as any;
    const prisma = { userSession: { deleteMany } } as any;
    const service = new DeviceRetentionService(devices, prisma);
    return { service, sweepDevices, deleteMany };
  };

  it('sweep delegates to trusted device sweep', async () => {
    const { service, sweepDevices } = make({ sweepDevices: async () => 2 });
    const now = new Date('2026-11-19T00:00:00Z');
    expect(await service.sweep(now)).toBe(2);
    expect(sweepDevices).toHaveBeenCalledWith(now);
    await service.sweep();
    expect(sweepDevices).toHaveBeenCalled();
  });

  it('sweepSessionHistory deletes rows older than 90 days', async () => {
    const { service, deleteMany } = make({ deleteMany: async () => ({ count: 4 }) });
    const now = new Date('2026-11-19T00:00:00Z');
    expect(await service.sweepSessionHistory(now)).toBe(4);
    const cutoff = deleteMany.mock.calls[0]![0].where.endedAt.lt as Date;
    expect(now.getTime() - cutoff.getTime()).toBe(SESSION_HISTORY_RETENTION_DAYS * 24 * 60 * 60 * 1000);
    await service.sweepSessionHistory();
    expect(deleteMany).toHaveBeenCalledTimes(2);
  });

  it('onApplicationBootstrap is a no-op in test env', () => {
    process.env.NODE_ENV = 'test';
    const { service } = make();
    const intervalSpy = jest.spyOn(global, 'setInterval');
    service.onApplicationBootstrap();
    expect(intervalSpy).not.toHaveBeenCalled();
    service.onModuleDestroy();
  });

  it('bootstrap outside test runs an initial sweep and schedules cleanup; destroy clears timer', async () => {
    process.env.NODE_ENV = 'production';
    const unref = jest.fn();
    const fakeTimer = { unref } as any;
    jest.spyOn(global, 'setInterval').mockReturnValue(fakeTimer);
    const clearSpy = jest.spyOn(global, 'clearInterval').mockImplementation(() => undefined as any);
    const { service, sweepDevices, deleteMany } = make({
      sweepDevices: async () => 1,
      deleteMany: async () => ({ count: 2 }),
    });
    const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined as any);

    service.onApplicationBootstrap();
    expect(global.setInterval).toHaveBeenCalledWith(expect.any(Function), DEVICE_SWEEP_INTERVAL_MS);
    expect(unref).toHaveBeenCalled();

    await new Promise((r) => setImmediate(r));
    await Promise.resolve();
    expect(sweepDevices).toHaveBeenCalled();
    expect(deleteMany).toHaveBeenCalled();
    expect(logSpy).toHaveBeenCalled();

    service.onModuleDestroy();
    expect(clearSpy).toHaveBeenCalledWith(fakeTimer);
  });

  it('sweepSafely logs nothing when nothing removed', async () => {
    const { service } = make({ sweepDevices: async () => 0, deleteMany: async () => ({ count: 0 }) });
    const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined as any);
    await (service as any).sweepSafely();
    expect(logSpy).not.toHaveBeenCalled();
  });

  it('sweepSafely logs failures without throwing', async () => {
    process.env.NODE_ENV = 'production';
    const unref = jest.fn();
    const fakeTimer = { unref } as any;
    jest.spyOn(global, 'setInterval').mockReturnValue(fakeTimer);
    jest.spyOn(global, 'clearInterval').mockImplementation(() => undefined as any);
    const { service } = make({ sweepDevices: async () => { throw new Error('boom'); } });
    const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined as any);

    service.onApplicationBootstrap();
    await new Promise((r) => setImmediate(r));
    await Promise.resolve();
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('device.retention.failed boom'));
    service.onModuleDestroy();
  });

  it('sweepSafely handles non-Error failures', async () => {
    process.env.NODE_ENV = 'production';
    const unref = jest.fn();
    const fakeTimer = { unref } as any;
    jest.spyOn(global, 'setInterval').mockReturnValue(fakeTimer);
    jest.spyOn(global, 'clearInterval').mockImplementation(() => undefined as any);
    const { service } = make({ sweepDevices: async () => { throw 'nope'; } });
    const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined as any);

    service.onApplicationBootstrap();
    await new Promise((r) => setImmediate(r));
    await Promise.resolve();
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('unknown'));
    service.onModuleDestroy();
  });
});
