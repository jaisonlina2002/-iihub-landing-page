import { Injectable, Logger } from '@nestjs/common';

import { NotificationType } from '../../../notification-service/notifications/notification-types';
import { NotificationsService } from '../../../notification-service/notifications/notifications.service';

/**
 * Tells the person when a sign-in signed one of their other sessions out
 * (M2-6-16B).
 *
 * At most three devices may be signed in at once. When a fourth signs in, the
 * least recently used session is dropped - the person is told, because a
 * session ending on a device they are still using looks like a problem, and
 * because it is exactly the moment a person would want to check the list.
 *
 * It is an Account & Security notification: it always arrives and is always
 * emailed, whatever the person's own switches say.
 */
@Injectable()
export class SessionEvictionNotifier {
  private readonly logger = new Logger(SessionEvictionNotifier.name);

  constructor(private readonly notifications: NotificationsService) {}

  /**
   * Best effort: a failure to write the notice must never fail the sign-in,
   * which has already been authenticated at this point.
   */
  async notify(userId: string, evictedSessionIds: string[]): Promise<void> {
    for (const sessionId of evictedSessionIds) {
      try {
        await this.notifications.write({
          userId,
          type: NotificationType.SECURITY_ALERT,
          title: 'You were signed out on another device',
          body:
            'You can be signed in on at most 3 devices at once. Signing in on a new ' +
            'one signed out the device you used least recently. If that was not you, ' +
            'change your password now.',
          entityType: 'user',
          entityId: userId,
          eventId: this.notifications.eventIdFor(
            'security_alert',
            'session_evicted',
            userId,
            sessionId,
          ),
        });
      } catch (error) {
        this.logger.warn(
          `notification.session-evicted.failed user=${userId} ${
            error instanceof Error ? error.message : 'unknown'
          }`,
        );
      }
    }
  }
}
