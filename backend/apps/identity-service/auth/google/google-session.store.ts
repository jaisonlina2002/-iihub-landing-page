import { randomBytes } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';
import Redis from 'ioredis';

import { REDIS_CLIENT } from '../../../../libs/cache/redis.constants';
import type { GoogleProfile } from './google-oauth.client';
import {
  GOOGLE_PENDING_TTL_SECONDS,
  GOOGLE_REDIS_PREFIX,
  GOOGLE_STATE_TTL_SECONDS,
} from './google.constants';

/**
 * Short-lived Google sign-in state in Redis:
 *  - the PKCE verifier for a sign-in that has started (one use, 10 minutes);
 *  - the profile of a first-time user waiting on the confirm screen
 *    (15 minutes), reachable only through its random ticket.
 */
@Injectable()
export class GoogleSessionStore {
  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  async saveState(state: string, codeVerifier: string): Promise<void> {
    await this.redis.set(
      GOOGLE_REDIS_PREFIX.state + state,
      codeVerifier,
      'EX',
      GOOGLE_STATE_TTL_SECONDS,
    );
  }

  /** Reads and deletes in one step, so a callback URL can never be replayed. */
  async consumeState(state: string): Promise<string | null> {
    return this.redis.getdel(GOOGLE_REDIS_PREFIX.state + state);
  }

  async savePending(profile: GoogleProfile): Promise<string> {
    const ticket = randomBytes(32).toString('base64url');
    await this.redis.set(
      GOOGLE_REDIS_PREFIX.pending + ticket,
      JSON.stringify(profile),
      'EX',
      GOOGLE_PENDING_TTL_SECONDS,
    );
    return ticket;
  }

  async getPending(ticket: string): Promise<GoogleProfile | null> {
    const raw = await this.redis.get(GOOGLE_REDIS_PREFIX.pending + ticket);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as GoogleProfile;
    } catch {
      return null;
    }
  }

  async deletePending(ticket: string): Promise<void> {
    await this.redis.del(GOOGLE_REDIS_PREFIX.pending + ticket);
  }
}
