import { describe, expect, it, jest } from '@jest/globals';

import { NOTIFICATION_RETENTION_DAYS, NotificationRetentionService } from './notification-retention.service';

describe('NotificationRetentionService', () => {
  it('purges notifications older than 60 days from the store (the TTL index does the same; this is the backstop)', async () => {
    const purgeOlderThan = jest.fn(async (_cutoff: Date) => 3);
    const service = new NotificationRetentionService({ purgeOlderThan } as never);
    const now = new Date('2026-11-07T00:00:00Z');

    expect(await service.sweep(now)).toBe(3);

    const cutoff = purgeOlderThan.mock.calls[0]![0];
    expect(now.getTime() - cutoff.getTime()).toBe(NOTIFICATION_RETENTION_DAYS * 86_400_000);
  });
});
