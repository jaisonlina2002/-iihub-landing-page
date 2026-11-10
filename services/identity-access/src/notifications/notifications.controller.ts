import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';

import { RequireAccountTypes } from '../auth/rbac/rbac.decorators';
import { CurrentSession } from '../auth/session/session.decorators';
import type { SessionPrincipal } from '../auth/session/session.types';
import { NotificationsService } from './notifications.service';
import { ListNotificationsQueryDto } from './dto/notifications.dto';

/**
 * Notifications: what happened to the signed-in person's posts and
 * applications. Every route resolves the recipient from the session - no
 * identifier is accepted that could point at another person's row.
 */
@Controller('api/notifications')
@RequireAccountTypes('individual', 'organization', 'institution')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  /** The recipient's notifications, newest first, keyset-cursor paged. */
  @Get()
  list(
    @CurrentSession() session: SessionPrincipal,
    @Query() dto: ListNotificationsQueryDto,
  ) {
    return this.notifications.listForUser(session.userId, dto);
  }

  /** Whether the recipient has at least one unread notification (bell badge). */
  @Get('has-unread')
  @HttpCode(HttpStatus.OK)
  hasUnread(@CurrentSession() session: SessionPrincipal) {
    return this.notifications.hasUnread(session.userId);
  }

  /** Mark one notification as read. */
  @Post(':id/read')
  @HttpCode(HttpStatus.OK)
  markRead(
    @CurrentSession() session: SessionPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.notifications.markRead(session.userId, id);
  }

  /** Mark all of the recipient's notifications as read. */
  @Post('read-all')
  @HttpCode(HttpStatus.OK)
  markReadAll(@CurrentSession() session: SessionPrincipal) {
    return this.notifications.markReadAll(session.userId);
  }
}
