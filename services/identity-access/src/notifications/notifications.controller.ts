import {
  Body,
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';

import { CurrentSession } from '../auth/session/session.decorators';
import type { SessionPrincipal } from '../auth/session/session.types';
import { RateLimitService } from '../rate-limit/rate-limit.service';
import { ListNotificationsDto } from './dto/list-notifications.dto';
import { UpdateNotificationPreferencesDto } from './dto/preferences.dto';
import { NotificationsService } from './notifications.service';

@Controller('api/notifications')
export class NotificationsController {
  constructor(
    private readonly notifications: NotificationsService,
    private readonly rateLimit: RateLimitService,
  ) {}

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

  @Get('unread-count')
  unreadCount(@CurrentSession() session: SessionPrincipal) {
    return this.notifications.unreadCount(session.userId);
  }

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

  @Put(':id/read')
  markRead(@CurrentSession() session: SessionPrincipal, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.notifications.markRead(session.userId, id);
  }
}
