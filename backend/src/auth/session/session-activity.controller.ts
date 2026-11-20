import { Controller, HttpCode, Post } from '@nestjs/common';

import { CurrentSession } from './session.decorators';
import { SessionService } from './session.service';
import type { SessionPrincipal } from './session.types';

/**
 * POST /api/session/activity - "the person did something" (M2-6-16A).
 *
 * The idle timeout is measured against real activity, so the browser tells us
 * when it happens: after a scroll, click, keypress, touch, page change or the
 * tab becoming visible, the web app calls this (at most every five minutes).
 *
 * It is a POST with no body and no answer of its own: 204 says "recorded", and
 * the same 401 as everywhere else says the session is gone. Nothing here
 * reveals whether the session is idle - that stays the guard's business.
 */
@Controller('api/session')
export class SessionActivityController {
  constructor(private readonly sessions: SessionService) {}

  @Post('activity')
  @HttpCode(204)
  async activity(@CurrentSession() session: SessionPrincipal): Promise<void> {
    await this.sessions.recordActivity(session.userId, session.sessionId);
  }
}
