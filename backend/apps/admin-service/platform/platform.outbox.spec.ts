import { jest } from '@jest/globals';

import type { PrismaService } from '../../../libs/database/postgres/prisma.service';
import type { EventOutboxService } from '../../../libs/events/event-outbox.service';
import { SUBJECT_ORG } from '../../../libs/contracts/events';
import { PlatformService } from './platform.service';

describe('PlatformService outbox', () => {
  it('emits org update on decision', async () => {
    const tx = {
      organization: { update: jest.fn<(a: unknown) => Promise<any>>().mockResolvedValue({}) },
      institution: { update: jest.fn() },
    };
    const prisma = {
      organization: { findFirst: jest.fn<(a: unknown) => Promise<any>>().mockResolvedValue({ status: 'pending_approval' }) },
      $transaction: jest.fn(async (fn: any) => fn(tx)),
    } as unknown as PrismaService;
    const events = { add: jest.fn<(e: unknown, db: unknown) => Promise<string>>().mockResolvedValue('e1') } as unknown as EventOutboxService;
    const svc = new PlatformService(prisma, { logAction: jest.fn() } as any, undefined, events);
    await svc.decide('admin1', 'organization', 'org1', { action: 'approve' } as any, {} as any);
    expect(events.add).toHaveBeenCalledWith({ subject: SUBJECT_ORG, payload: { organizationId: 'org1' } }, tx);
  });
});
