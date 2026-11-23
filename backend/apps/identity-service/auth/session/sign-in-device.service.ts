import { Injectable, Logger, Optional } from '@nestjs/common';

import { GeoLocationService } from '../../../../libs/common/ip-location/geo-location.service';
import { NotificationType, type NewLoginData } from '../../../notification-service/notifications/notification-types';
import { NotificationsService } from '../../../notification-service/notifications/notifications.service';
import { DEVICE_COOKIE, serializeCookie } from './cookie.util';
import type { DeviceRecord } from './session.types';
import { TrustedDeviceService, DEVICE_RETENTION_DAYS } from './trusted-device.service';

/**
 * What a sign-in needs to know about the device it came from (M2-6-12A,
 * M2-6-12C).
 */
export interface SignInContext {
  /** The device cookie the browser sent, if any. */
  deviceCookie?: string;
  userAgent?: string;
  ipAddress?: string;
}

/** The result of a sign-in that has been tied to a device. */
export interface SignInDevice {
  /** The device the sign-in came from. */
  device: DeviceRecord;
  /** True when this browser had never signed in to this account before. */
  isNew: boolean;
  /**
   * True when this was the person's FIRST device. A first sign-in is not an
   * intrusion, so it raises no alert (TC_LOGIN_004 expects one alert for a
   * new device when a known one already exists).
   */
  isFirstDevice: boolean;
  /** The value to put in the device cookie. */
  cookieValue: string;
  /** The hash to store on the session, so the session names its device. */
  deviceHash: string;
  /** The Set-Cookie header for the device cookie. */
  cookie: string;
}

/**
 * Ties a sign-in to the device it came from, and warns when that device is
 * new.
 *
 * The warning is an Account & Security notification: it always arrives and
 * is always emailed, whatever the person's own switches say (the master doc's
 * rule that a security event is never switched off).
 */
@Injectable()
export class SignInDeviceService {
  private readonly logger = new Logger(SignInDeviceService.name);

  constructor(
    private readonly devices: TrustedDeviceService,
    private readonly notifications: NotificationsService,
    // The city of a sign-in, for the email. Optional: a checkout without the
    // GeoIP database still works, it just says "Unknown location".
    @Optional() private readonly geo?: GeoLocationService,
  ) {}

  /**
   * Records the device a sign-in came from, and raises the new-device alert
   * when it has not been seen before.
   *
   * The alert is best effort: a failure to write it must never fail the
   * sign-in, which has already been authenticated at this point.
   */
  async record(userId: string, context: SignInContext): Promise<SignInDevice> {
    const resolved = await this.devices.resolveDevice(
      userId,
      context.deviceCookie,
      context.userAgent,
      context.ipAddress,
    );

    if (resolved.isNew && !resolved.isFirstDevice) {
      await this.alertNewDevice(userId, resolved.device);
    }

    return {
      device: resolved.device,
      isNew: resolved.isNew,
      isFirstDevice: resolved.isFirstDevice,
      cookieValue: resolved.cookieValue,
      deviceHash: resolved.deviceHash,
      cookie: serializeCookie(DEVICE_COOKIE, resolved.cookieValue, {
        maxAgeSeconds: DEVICE_RETENTION_DAYS * 24 * 60 * 60,
      }),
    };
  }

  /**
   * One Account & Security notification and one email for a sign-in from a
   * device the person has not used before, when they already had one
   * (TC_LOGIN_004).
   *
   * The event id carries the device id, so a retried sign-in from the same
   * new device does not write a second notification.
   */
  private async alertNewDevice(userId: string, device: DeviceRecord): Promise<void> {
    try {
      // The facts the email shows: where it came from, and when. The place is
      // the city of the SHORTENED network - the full address never leaves the
      // audit log.
      const newLogin: NewLoginData = {
        device: device.label,
        location: this.placeOf(device.maskedIp),
        at: new Date().toISOString(),
      };
      await this.notifications.write({
        userId,
        type: NotificationType.SECURITY_ALERT,
        title: 'A new device signed in to your account',
        body: `A sign-in from ${device.label} was not recognised. If this was not you, change your password now and sign out other devices.`,
        entityType: 'user',
        entityId: userId,
        eventId: this.notifications.eventIdFor('security_alert', 'new_device', userId, device.id),
        data: { newLogin },
      });
    } catch (error) {
      this.logger.warn(
        `notification.new-device-alert.failed user=${userId} ${error instanceof Error ? error.message : 'unknown'}`,
      );
    }
  }

  /**
   * Where the sign-in came from, in words: "Madurai, Tamil Nadu, India".
   *
   * The country is written out rather than given as two letters, because this
   * line is read by a person in an email, not by a screen that knows what
   * "IN" means. Null when the lookup does not know the place.
   */
  private placeOf(maskedIp: string | null): string | null {
    const parts = this.geo?.locateParts(maskedIp);
    if (!parts) return null;
    const list = [
      parts.city,
      parts.region !== parts.city ? parts.region : null,
      parts.country,
    ].filter((part): part is string => !!part);
    return list.length ? list.join(', ') : null;
  }
}
