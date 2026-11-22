import { jest } from '@jest/globals';

import type { PrismaService } from '../../../libs/database/postgres/prisma.service';
import type { EventOutboxService } from '../../../libs/events/event-outbox.service';
import { SUBJECT_USER } from '../../../libs/contracts/events';
import { ProfileService } from './profile.service';

function build() {
  const prisma = {
    user: {
      findUnique: jest.fn<(a: unknown) => Promise<any>>(),
      update: jest.fn<(a: unknown) => Promise<any>>().mockResolvedValue({}),
      findFirst: jest.fn<(a: unknown) => Promise<any>>(),
    },
    $transaction: jest.fn(async (fn: any) => fn(prisma)),
  } as unknown as PrismaService;
  const events = { add: jest.fn<(e: unknown, db: unknown) => Promise<string>>().mockResolvedValue('e1') } as unknown as EventOutboxService;
  const affiliations = { checkLinks: jest.fn<(a: unknown) => Promise<any>>().mockResolvedValue({ blocked: new Set<string>() }), syncUser: jest.fn() } as any;
  const svc = new (ProfileService as any)(prisma, affiliations, undefined, events) as ProfileService;
  return { svc, prisma, events };
}

describe('ProfileService outbox', () => {
  it('emits user update on privacy save', async () => {
    const { svc, prisma, events } = build();
    (prisma.user.findUnique as any).mockResolvedValue({ id: 'u1', visibility: 'public', visibilityAudience: [], visibilityPeople: [], hideContactInfo: false, allowAlertMatching: true });
    await svc.savePrivacy('u1', { hideContactInfo: true } as any);
    expect(events.add).toHaveBeenCalledWith({ subject: SUBJECT_USER, payload: { userId: 'u1' } }, prisma);
  });
});
