import {
  Body,
  Controller,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Get,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';

import { CurrentSession } from '../../../identity-service/auth/session/session.decorators';
import type { SessionPrincipal } from '../../../identity-service/auth/session/session.types';
import { RateLimitService } from '../../../../libs/rate-limit/rate-limit.service';
import { NdaInboxQueryDto, SignNdaDto } from './nda.dto';
import { type NdaDecision, NdaService } from './nda.service';

/**
 * NDA gating (project plan objective #5). Every route needs a live session
 * (global SessionGuard); nothing here is public.
 *
 * Reader
 *   POST /api/feed/:postId/nda            sign (a pending agreement; idempotent)
 * Owner
 *   GET  /api/nda/requests?status&limit&cursor
 *   POST /api/nda/requests/:agreementId/approve | revoke
 *
 * The reader's state for a post rides on the feed's own responses
 * (gated / ndaState), so there is no status route to keep in step.
 */
@Controller()
export class NdaController {
  constructor(
    private readonly nda: NdaService,
    private readonly rateLimit: RateLimitService,
  ) {}

  @Post('api/feed/:postId/nda')
  @HttpCode(HttpStatus.OK)
  async sign(
    @CurrentSession() session: SessionPrincipal,
    @Param('postId', ParseUUIDPipe) postId: string,
    @Body() dto: SignNdaDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.limit(res, () => this.rateLimit.checkNdaSign(session.userId));
    return this.nda.sign(session.userId, postId, dto.signature, session.sessionId);
  }

  @Get('api/nda/requests')
  inbox(@CurrentSession() session: SessionPrincipal, @Query() query: NdaInboxQueryDto) {
    return this.nda.inbox(session.userId, query);
  }

  @Post('api/nda/requests/:agreementId/approve')
  @HttpCode(HttpStatus.OK)
  approve(@CurrentSession() session: SessionPrincipal, @Param('agreementId', ParseUUIDPipe) agreementId: string) {
    return this.decide(session, agreementId, 'approve');
  }

  @Post('api/nda/requests/:agreementId/revoke')
  @HttpCode(HttpStatus.OK)
  revoke(@CurrentSession() session: SessionPrincipal, @Param('agreementId', ParseUUIDPipe) agreementId: string) {
    return this.decide(session, agreementId, 'revoke');
  }

  private decide(session: SessionPrincipal, agreementId: string, decision: NdaDecision) {
    return this.nda.decide(session.userId, agreementId, decision, session.sessionId);
  }

  private async limit(res: Response, check: () => Promise<{ allowed: boolean; retryAfter: number }>) {
    const result = await check();
    if (!result.allowed) {
      res.header('Retry-After', String(result.retryAfter));
      throw new HttpException(
        { statusCode: 429, message: 'Too many requests', retryAfter: result.retryAfter },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }
}
