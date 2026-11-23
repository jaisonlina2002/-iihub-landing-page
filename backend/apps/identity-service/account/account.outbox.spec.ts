import { jest } from '@jest/globals';

import type { PrismaService } from '../../../libs/database/postgres/prisma.service';
import type { EventOutboxService } from '../../../libs/events/event-outbox.service';
import { SUBJECT_USER } from '../../../libs/contracts/events';
import { AccountService } from './account.service';

function build() {
  const prisma = {
    user: {
      update: jest.fn<(a: unknown) => Promise<any>>().mockResolvedValue({}),
      findUnique: jest.fn<(a: unknown) => Promise<any>>(),
    },
    $transaction: jest.fn(async (fn: any) => fn(prisma)),
  } as unknown as PrismaService;
  const events = { add: jest.fn<(e: unknown, db: unknown) => Promise<string>>().mockResolvedValue('e1') } as unknown as EventOutboxService;
  const svc = new AccountService(prisma, {} as any, {} as any, {} as any, { logAction: jest.fn() } as any, { get: jest.fn(), set: jest.fn(), del: jest.fn(), incr: jest.fn(), expire: jest.fn() } as any, undefined, events);
  return { svc, prisma, events };
}

describe('AccountService outbox', () => {
  it('emits user update on name change', async () => {
    const { svc, prisma, events } = build();
    (prisma.user.findUnique as any).mockResolvedValue({ firstName: 'A', email: 'a@b.com', phone: null, emailVerified: true, phoneVerified: false, passwordHash: 'h', accountType: 'individual' });
    await svc.updateName('u1', { firstName: 'B', lastName: 'C' } as any, { sessionId: 's1' } as any);
    expect(events.add).toHaveBeenCalledWith({ subject: SUBJECT_USER, payload: { userId: 'u1' } }, prisma);
  });
});
