import Redis from 'ioredis';
import { ConfigService } from '@nestjs/config';
import { REDIS_CLIENT } from './redis.constants';

export const redisProvider = {
  provide: REDIS_CLIENT,
  inject: [ConfigService],
  useFactory: (configService: ConfigService) => {
    const redisUrl = configService.get<string>('REDIS_URL');
    const password = configService.get<string>('REDIS_PASSWORD');

    if (redisUrl) {
      return new Redis(redisUrl, {
        password,
      });
    }

    const host = configService.get<string>('REDIS_HOST', 'localhost');
    const port = configService.get<number>('REDIS_PORT', 6379);

    return new Redis({
      host,
      port,
      password,
    });
  },
};