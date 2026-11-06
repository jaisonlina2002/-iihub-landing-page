import { describe, expect, it, jest } from '@jest/globals';

import {
  NOTIFICATION_RETENTION_DAYS,
  NotificationRetentionService,
  RETENTION_BATCH,
} from './notification-retention.service';

describe('NotificationRetentionService', () => {
  it('deletes with a cutoff 60 days before now', async () => {
    const exec = jest.fn(async (_strings: unknown, ...values: unknown[]) => {
      void values;
      return 3;
    });
    const service = new NotificationRetentionService({ $executeRaw: exec } as never);
    const now = new Date('2026-11-07T00:00:00Z');

    expect(await service.sweep(now)).toBe(3);

    const cutoff = exec.mock.calls[0][1] as Date;
    expect(now.getTime() - cutoff.getTime()).toBe(NOTIFICATION_RETENTION_DAYS * 86_400_000);
  });

  it('keeps going while full batches come back', async () => {
    const exec = jest
      .fn<(...args: unknown[]) => Promise<number>>()
      .mockResolvedValueOnce(RETENTION_BATCH)
      .mockResolvedValueOnce(RETENTION_BATCH)
      .mockResolvedValueOnce(7);
    const service = new NotificationRetentionService({ $executeRaw: exec } as never);

    expect(await service.sweep()).toBe(RETENTION_BATCH * 2 + 7);
    expect(exec).toHaveBeenCalledTimes(3);
  });
});
