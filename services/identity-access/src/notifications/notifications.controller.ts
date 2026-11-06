import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';

import { CurrentSession } from '../auth/session/session.decorators';
import type { SessionPrincipal } from '../auth/session/session.types';
import { ListNotificationsDto } from './dto/list-notifications.dto';
import { UpdateNotificationPreferencesDto } from './dto/preferences.dto';
import { NotificationsService } from './notifications.service';

@Controller('api/notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(@CurrentSession() session: SessionPrincipal, @Query() query: ListNotificationsDto) {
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
  markRead(@CurrentSession() session: SessionPrincipal, @Param('id') id: string) {
    return this.notifications.markRead(session.userId, id);
  }
}
