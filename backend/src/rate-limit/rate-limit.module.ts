import { Module } from '@nestjs/common';

import { RedisModule } from '../redis/redis.module';
import { RateLimitGuard } from './rate-limit.guard';
import { RateLimitService } from './rate-limit.service';

/**
 * The guard itself lives here, but the `APP_GUARD` registration does not: Nest
 * applies global guards in module-scan order, and the session/RBAC guards that
 * must run before it are registered by AuthModule. Declaring the enhancer here
 * would put the rate-limit guard ahead of SessionGuard, so authenticated
 * traffic would have been counted per IP instead of per user.
 *
 * AuthModule therefore registers it as an APP_GUARD of its own, last in its
 * provider list, so the execution order is SessionGuard -> RbacGuard ->
 * RateLimitGuard. Everything the module provides is exported for the controllers
 * that need the service directly.
 */
@Module({
  imports: [RedisModule],
  providers: [RateLimitService, RateLimitGuard],
  exports: [RateLimitService, RateLimitGuard],
})
export class RateLimitModule {}
