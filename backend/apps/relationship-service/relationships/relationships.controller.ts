import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';

import { CurrentSession } from '../../identity-service/auth/session/session.decorators';
import type { SessionPrincipal } from '../../identity-service/auth/session/session.types';
import { RateLimitService } from '../../../libs/rate-limit/rate-limit.service';
import { ConnectionRequestDto } from './dto/connection-request.dto';
import { ConnectionsQueryDto, ConnectionsSummaryQueryDto, PageQueryDto, PendingQueryDto } from './dto/page-query.dto';
import { MAX_STATUS_BATCH, RelationshipsService } from './relationships.service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** People-to-people connections and blocks. The caller is always the session user. */
@Controller('api/relationships')
export class RelationshipsController {
  constructor(
    private readonly relationships: RelationshipsService,
    private readonly rateLimit: RateLimitService,
  ) {}

  @Get()
  list(@CurrentSession() session: SessionPrincipal, @Query() query: PageQueryDto) {
    return this.relationships.list(session.userId, query.cursor, query.limit);
  }

  /** The Connections tab: by shared place, searched and sorted (connection-groups.query.ts). */
  @Get('connections')
  connections(@CurrentSession() session: SessionPrincipal, @Query() query: ConnectionsQueryDto) {
    return this.relationships.connectionsView(session.userId, query);
  }

  /** Counts for the Connections tab: every connection once, per category and per shared group. */
  @Get('connections/summary')
  connectionsSummary(@CurrentSession() session: SessionPrincipal, @Query() query: ConnectionsSummaryQueryDto) {
    return this.relationships.connectionsSummary(session.userId, query.q);
  }

  @Get('suggestions')
  suggestions(@CurrentSession() session: SessionPrincipal, @Query() query: PageQueryDto) {
    return this.relationships.suggestions(session.userId, query.limit);
  }

  @Get('blocked')
  blocked(@CurrentSession() session: SessionPrincipal, @Query() query: PageQueryDto) {
    return this.relationships.blocked(session.userId, query.cursor, query.limit);
  }

  @Get('pending')
  pending(@CurrentSession() session: SessionPrincipal, @Query() query: PendingQueryDto) {
    return this.relationships.pending(session.userId, query.direction, query.cursor, query.limit);
  }

  /** Where the caller stands with up to 50 people at once: ?ids=<uuid>,<uuid>,... */
  @Get('statuses')
  statuses(@CurrentSession() session: SessionPrincipal, @Query('ids') ids?: string) {
    const list = (ids ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    if (list.length === 0) return {};
    if (list.length > MAX_STATUS_BATCH || list.some((id) => !UUID.test(id))) {
      throw new BadRequestException(`ids must be 1 to ${MAX_STATUS_BATCH} user ids`);
    }
    return this.relationships.statuses(session.userId, list.map((id) => id.toLowerCase()));
  }

  @Get('status/:userId')
  status(@CurrentSession() session: SessionPrincipal, @Param('userId', new ParseUUIDPipe()) userId: string) {
    return this.relationships.status(session.userId, userId);
  }

  /** The "How do you know them?" options before a request is sent. */
  @Get('context/:userId')
  context(@CurrentSession() session: SessionPrincipal, @Param('userId', new ParseUUIDPipe()) userId: string) {
    return this.relationships.howMetContext(session.userId, userId);
  }

  @Post('request/:userId')
  async request(
    @CurrentSession() session: SessionPrincipal,
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @Body() body: ConnectionRequestDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const ip = req.ip ?? 'unknown';
    const limit = await this.rateLimit.checkConnectionRequest(session.userId, ip);
    if (!limit.allowed) {
      res.header('Retry-After', String(limit.retryAfter));
      throw new HttpException(
        { statusCode: 429, message: 'You are sending requests too quickly. Try again in a moment.', retryAfter: limit.retryAfter },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    // The limit a person can actually meet: invitations sent in the last 7 days.
    const week = await this.rateLimit.invitationAllowance(session.userId);
    if (!week.allowed) {
      res.header('Retry-After', String(week.retryAfter));
      const after = week.resetAt
        ? week.resetAt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' })
        : 'next week';
      throw new HttpException(
        {
          statusCode: 429,
          message: `You've reached the weekly invitation limit. You can send more after ${after}.`,
          retryAfter: week.retryAfter,
          resetAt: week.resetAt?.toISOString() ?? null,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const sent = await this.relationships.request(session.userId, userId, ip, body?.howMet);
    // Counted only once the invitation exists; a failure to count never undoes it.
    await this.rateLimit.recordInvitation(session.userId).catch(() => undefined);
    return sent;
  }

  @Post('block/:userId')
  @HttpCode(200)
  block(@CurrentSession() session: SessionPrincipal, @Param('userId', new ParseUUIDPipe()) userId: string) {
    return this.relationships.block(session.userId, userId);
  }

  @Delete('block/:userId')
  unblock(@CurrentSession() session: SessionPrincipal, @Param('userId', new ParseUUIDPipe()) userId: string) {
    return this.relationships.unblock(session.userId, userId);
  }

  /** Remove a connection (no block). */
  @Delete('connection/:userId')
  remove(@CurrentSession() session: SessionPrincipal, @Param('userId', new ParseUUIDPipe()) userId: string) {
    return this.relationships.remove(session.userId, userId);
  }

  @Post(':id/accept')
  @HttpCode(200)
  accept(@CurrentSession() session: SessionPrincipal, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.relationships.accept(session.userId, id);
  }

  @Post(':id/decline')
  @HttpCode(200)
  decline(@CurrentSession() session: SessionPrincipal, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.relationships.decline(session.userId, id);
  }

  @Post(':id/withdraw')
  @HttpCode(200)
  withdraw(@CurrentSession() session: SessionPrincipal, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.relationships.withdraw(session.userId, id);
  }
}
