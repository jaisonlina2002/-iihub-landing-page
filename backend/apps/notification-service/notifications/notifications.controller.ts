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
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';

import { ConfigService } from '@nestjs/config';

import { BackgroundRequest, CurrentSession, Public } from '../../identity-service/auth/session/session.decorators';
import { verifyUnsubscribeToken } from '../../../libs/mail/email-templates';
import type { SessionPrincipal } from '../../identity-service/auth/session/session.types';
import { RateLimitService } from '../../../libs/rate-limit/rate-limit.service';
import { ListNotificationsDto } from './dto/list-notifications.dto';
import { UpdateNotificationPreferencesDto } from './dto/preferences.dto';
import { NotificationsService } from './notifications.service';

@Controller('api/notifications')
export class NotificationsController {
  constructor(
    private readonly notifications: NotificationsService,
    private readonly rateLimit: RateLimitService,
    private readonly config: ConfigService,
  ) {}

  /** The one-click link in every digest. No sign-in: the signed token is the proof.
   *  E.1: expiry enforced in the token, replay is idempotent (digest switched off again), rate-limited per IP. */
  @Public()
  @Post('unsubscribe')
  @HttpCode(200)
  async unsubscribe(
    @Body() body: { token?: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const ip = req.ip ?? req.socket?.remoteAddress ?? 'unknown';
    const limit = await this.rateLimit.checkUnsubscribe(ip);
    if (!limit.allowed) {
      res.header('Retry-After', String(limit.retryAfter));
      throw new HttpException(
        { statusCode: 429, message: 'Too many requests', retryAfter: limit.retryAfter },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const userId = typeof body?.token === 'string' ? verifyUnsubscribeToken(body.token, this.config.get<string>('JWT_SECRET', '')) : null;
    if (!userId) throw new BadRequestException('This link is not valid or has expired. Switch the digest off in Settings instead.');
    await this.notifications.unsubscribeDigest(userId);
    return { ok: true };
  }

  @Get()
  async list(
    @CurrentSession() session: SessionPrincipal,
    @Query() query: ListNotificationsDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const limit = await this.rateLimit.checkNotificationList(session.userId);
    if (!limit.allowed) {
      res.header('Retry-After', String(limit.retryAfter));
      throw new HttpException(
        { statusCode: 429, message: 'Too many requests', retryAfter: limit.retryAfter },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return this.notifications.list(session.userId, query);
  }

  /**
   * The bell's badge. The shell polls this every 15 seconds, so it is a
   * BACKGROUND request: it must not count as a user action, or an open tab
   * would keep its session alive forever (M2-6-16A).
   */
  @BackgroundRequest()
  @Get('unread-count')
  unreadCount(@CurrentSession() session: SessionPrincipal) {
    return this.notifications.unreadCount(session.userId);
  }

  /** A background read: the settings screen fetches it, the shell refreshes it. */
  @BackgroundRequest()
  @Get('preferences')
  preferences(@CurrentSession() session: SessionPrincipal) {
    return this.notifications.preferences(session.userId);
  }

  @Put('preferences')
  updatePreferences(
    @CurrentSession() session: SessionPrincipal,
    @Body() dto: UpdateNotificationPreferencesDto,
  ) {
    return this.notifications.updatePreferences(session.userId, dto);
  }

  @Post('mark-all-read')
  markAllRead(@CurrentSession() session: SessionPrincipal) {
    return this.notifications.markAllRead(session.userId);
  }

  @Post('clear-all')
  clearAll(@CurrentSession() session: SessionPrincipal) {
    return this.notifications.clearAll(session.userId);
  }

  @Delete(':id')
  remove(@CurrentSession() session: SessionPrincipal, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.notifications.remove(session.userId, id);
  }

  @Put(':id/read')
  markRead(@CurrentSession() session: SessionPrincipal, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.notifications.markRead(session.userId, id);
  }
}
