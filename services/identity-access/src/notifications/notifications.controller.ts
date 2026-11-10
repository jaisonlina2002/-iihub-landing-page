import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';

import { RequireAccountTypes } from '../auth/rbac/rbac.decorators';
import { CurrentSession } from '../auth/session/session.decorators';
import type { SessionPrincipal } from '../auth/session/session.types';
import { NotificationsService } from './notifications.service';
import { ListNotificationsQueryDto } from './dto/notifications.dto';

/**
 * Notification CRUD API (Sprint 6 spec §7). Every route resolves the
 * recipient from the session - no identifier is accepted that could point at
 * another person's rows (spec §10).
 *
 * The spec names are the routes to use. The older names (has-unread,
 * POST :id/read, read-all) stay as aliases until the web app moves over, and
 * should then be removed.
 */
@Controller('api/notifications')
@RequireAccountTypes('individual', 'organization', 'institution')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  /**
   * The caller's notifications, newest first, 20 per page by default
   * (`limit` up to 50). `unread=true` for the Unread tab; `cursor` from the
   * previous page's `nextCursor`. Rate limited to 30 a minute per person.
   */
  @Get()
  list(
    @CurrentSession() session: SessionPrincipal,
    @Query() dto: ListNotificationsQueryDto,
  ) {
    return this.notifications.listForUser(session.userId, dto);
  }

  /** The bell badge: `{ unreadCount, more }`, where `more` means show "99+". */
  @Get('unread-count')
  unreadCount(@CurrentSession() session: SessionPrincipal) {
    return this.notifications.unreadCount(session.userId);
  }

  /** @deprecated alias of unread-count, kept for the current web bell. */
  @Get('has-unread')
  hasUnread(@CurrentSession() session: SessionPrincipal) {
    return this.notifications.unreadCount(session.userId);
  }

  /** Mark one notification read. Owner only: 403 for anyone else, 404 if missing. */
  @Put(':id/read')
  @HttpCode(HttpStatus.OK)
  markRead(
    @CurrentSession() session: SessionPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.notifications.markRead(session.userId, id);
  }

  /** @deprecated alias of PUT :id/read, kept for the current web bell. */
  @Post(':id/read')
  @HttpCode(HttpStatus.OK)
  markReadLegacy(
    @CurrentSession() session: SessionPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.notifications.markRead(session.userId, id);
  }

  /** Mark all of the caller's notifications read. */
  @Post('mark-all-read')
  @HttpCode(HttpStatus.OK)
  markAllRead(@CurrentSession() session: SessionPrincipal) {
    return this.notifications.markReadAll(session.userId);
  }

  /** @deprecated alias of mark-all-read, kept for the current web bell. */
  @Post('read-all')
  @HttpCode(HttpStatus.OK)
  markReadAllLegacy(@CurrentSession() session: SessionPrincipal) {
    return this.notifications.markReadAll(session.userId);
  }
}
