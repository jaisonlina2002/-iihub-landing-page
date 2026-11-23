import { jest } from '@jest/globals';

import type { PrismaService } from '../../../../libs/database/postgres/prisma.service';
import type { EventOutboxService } from '../../../../libs/events/event-outbox.service';
import { SUBJECT_INSTITUTION } from '../../../../libs/contracts/events';
import { RegistrationService } from './registration.service';

describe('RegistrationService outbox', () => {
  it('emits institution update on domain auto-approval', async () => {
    const tx = {
      institutionMember: { findFirst: jest.fn<(a: unknown) => Promise<any>>().mockResolvedValue({ institutionId: 'i1' }) },
      institution: { updateMany: jest.fn<(a: unknown) => Promise<any>>().mockResolvedValue({ count: 1 }) },
    };
    const events = { add: jest.fn<(e: unknown, db: unknown) => Promise<string>>().mockResolvedValue('e1') } as unknown as EventOutboxService;
    const svc = new RegistrationService({} as unknown as PrismaService, { logAction: jest.fn() } as any, {} as any, events);
    await (svc as any).approveInstitution(tx, 'u1');
    expect(events.add).toHaveBeenCalledWith({ subject: SUBJECT_INSTITUTION, payload: { institutionId: 'i1' } }, tx);
  });
});
