import { jest } from '@jest/globals';

import { Test, TestingModule } from '@nestjs/testing';

import { NotificationType } from '../../../notification-service/notifications/notification-types';
import { NotificationsService } from '../../../notification-service/notifications/notifications.service';
import { SessionEvictionNotifier } from './session-eviction.notifier';

/** The shape of the notification the notifier writes. */
interface WrittenNotification {
  userId: string;
  type: string;
  title: string;
  body?: string;
  eventId: string;
}

/**
 * M2-6-16B: the person is told when a sign-in signed one of their other
 * sessions out.
 */
describe('SessionEvictionNotifier (M2-6-16B)', () => {
  let notifier: SessionEvictionNotifier;
  let write: jest.Mock<(input: WrittenNotification) => Promise<void>>;

  beforeEach(async () => {
    write = jest.fn<(input: WrittenNotification) => Promise<void>>().mockResolvedValue(undefined);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SessionEvictionNotifier,
        {
          provide: NotificationsService,
          useValue: {
            write,
            // The real one hashes the parts into a uuid; the test only needs
            // it to be stable for the same parts.
            eventIdFor: (...parts: string[]) => parts.join(':'),
          },
        },
      ],
    }).compile();
    notifier = module.get(SessionEvictionNotifier);
  });

  it('writes nothing when no session was evicted', async () => {
    await notifier.notify('user-1', []);
    expect(write).not.toHaveBeenCalled();
  });

  it('writes one Account & Security notification per evicted session', async () => {
    await notifier.notify('user-1', ['session-a']);

    expect(write).toHaveBeenCalledTimes(1);
    const call = write.mock.calls[0][0];
    expect(call.userId).toBe('user-1');
    // Account & Security: it always arrives and is always emailed.
    expect(call.type).toBe(NotificationType.SECURITY_ALERT);
    expect(call.eventId).toContain('session_evicted');
    expect(call.title).toMatch(/signed out/i);
  });

  it('the event id is stable per session, so a retry does not notify twice', async () => {
    await notifier.notify('user-1', ['session-a']);
    await notifier.notify('user-1', ['session-a']);
    expect(write.mock.calls[0][0].eventId).toBe(write.mock.calls[1][0].eventId);
  });

  it('a failure to write never throws: the sign-in has already succeeded', async () => {
    write.mockRejectedValueOnce(new Error('notifications down'));
    await expect(notifier.notify('user-1', ['session-a'])).resolves.toBeUndefined();
  });
});
