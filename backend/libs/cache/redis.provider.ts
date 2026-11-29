import Redis from 'ioredis';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { REDIS_CLIENT } from './redis.constants';

const logger = new Logger('Redis');

/**
 * Logs a Redis client's connection errors instead of letting them go unhandled.
 *
 * ioredis emits 'error' on every failed write or reconnect attempt. With no
 * listener, Node prints "Unhandled error event" with a stack trace each time,
 * and an unhandled 'error' event can end the process. ioredis already
 * reconnects by itself, so a warning is enough: one line per outage, and one
 * when the connection is back.
 *
 * `duplicate()` copies the options but not the listeners, so call this on
 * every duplicated client too.
 */
export function watchRedisErrors<T extends Redis>(client: T, name = 'main'): T {
  let down = false;
  client.on('error', (error: Error) => {
    if (down) return;
    down = true;
    logger.warn(`redis.${name}.error ${error.message}; reconnecting`);
  });
  client.on('ready', () => {
    if (!down) return;
    down = false;
    logger.log(`redis.${name}.ready`);
  });
  return client;
}

export const redisProvider = {
  provide: REDIS_CLIENT,
  inject: [ConfigService],
  useFactory: (configService: ConfigService) => {
    const redisUrl = configService.get<string>('REDIS_URL');
    const password = configService.get<string>('REDIS_PASSWORD');

    if (redisUrl) {
      return watchRedisErrors(
        new Redis(redisUrl, {
          password,
        }),
      );
    }

    const host = configService.get<string>('REDIS_HOST', 'localhost');
    const port = configService.get<number>('REDIS_PORT', 6379);

    return watchRedisErrors(
      new Redis({
        host,
        port,
        password,
      }),
    );
  },
};
