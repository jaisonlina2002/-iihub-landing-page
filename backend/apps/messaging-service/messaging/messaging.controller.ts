import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';

import { CurrentSession } from '../../identity-service/auth/session/session.decorators';
import type { SessionPrincipal } from '../../identity-service/auth/session/session.types';
import {
  DeclineDto,
  InboxQueryDto,
  MessagingSettingsDto,
  ReadDto,
  ReportDto,
  SendMessageDto,
  StartConversationDto,
  ThreadQueryDto,
} from './dto/messaging.dto';
import { MessagingService } from './messaging.service';

/**
 * Messaging (docs/features/direct-messaging-spec.md §6). Every route needs a
 * session (global SessionGuard); the caller is always the session user, and a
 * thread the caller is not in answers 404. Sends go over HTTPS - written to
 * Postgres before anything is pushed - and the live events arrive on the
 * caller's existing notifications socket (chat:*).
 *
 *   GET   /api/messaging/conversations                 the inbox, newest first (keyset)
 *   POST  /api/messaging/conversations                 message a person (thread or request)
 *   GET   /api/messaging/conversations/:id             one thread: header + a page of messages
 *   POST  /api/messaging/conversations/:id/messages    send (idempotent on clientMsgId)
 *   POST  /api/messaging/conversations/:id/read        move my read pointer
 *   POST  /api/messaging/conversations/:id/clear       clear the chat for me only
 *   POST  /api/messaging/conversations/:id/accept      accept a request
 *   POST  /api/messaging/conversations/:id/decline     decline it politely
 *   POST  /api/messaging/conversations/:id/report      report, with a snapshot
 *   POST  /api/messaging/conversations/:id/block       block silently from the chat
 *   GET   /api/messaging/unread                        the bar badge
 *   GET   /api/messaging/can-message/:userId           what the profile's Message button does
 *   GET   /api/messaging/settings                      my messaging choices
 *   PATCH /api/messaging/settings                      change them (audited)
 *   POST  /api/messaging/heartbeat                     "I am here" (only if presence is on)
 */
@Controller('api/messaging')
export class MessagingController {
  constructor(private readonly messaging: MessagingService) {}

  @Get('conversations')
  inbox(@CurrentSession() s: SessionPrincipal, @Query() q: InboxQueryDto) {
    return this.messaging.inbox(s.userId, q.cursor, q.limit);
  }

  @Post('conversations')
  start(@CurrentSession() s: SessionPrincipal, @Body() body: StartConversationDto) {
    return this.messaging.start(s.userId, body);
  }

  @Get('conversations/:id')
  thread(@CurrentSession() s: SessionPrincipal, @Param('id', new ParseUUIDPipe()) id: string, @Query() q: ThreadQueryDto) {
    return this.messaging.thread(s.userId, id, q);
  }

  @Post('conversations/:id/messages')
  send(@CurrentSession() s: SessionPrincipal, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: SendMessageDto) {
    return this.messaging.send(s.userId, id, body);
  }

  @Post('conversations/:id/read')
  @HttpCode(200)
  read(@CurrentSession() s: SessionPrincipal, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: ReadDto) {
    return this.messaging.markRead(s.userId, id, body.upToId);
  }

  @Post('conversations/:id/clear')
  @HttpCode(200)
  clear(@CurrentSession() s: SessionPrincipal, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.messaging.clear(s.userId, id, s.sessionId);
  }

  @Post('conversations/:id/accept')
  @HttpCode(200)
  accept(@CurrentSession() s: SessionPrincipal, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.messaging.accept(s.userId, id, s.sessionId);
  }

  @Post('conversations/:id/decline')
  @HttpCode(200)
  decline(@CurrentSession() s: SessionPrincipal, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: DeclineDto) {
    return this.messaging.decline(s.userId, id, body.reason, s.sessionId);
  }

  @Post('conversations/:id/report')
  @HttpCode(200)
  report(@CurrentSession() s: SessionPrincipal, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: ReportDto) {
    return this.messaging.report(s.userId, id, body, s.sessionId);
  }

  @Post('conversations/:id/block')
  @HttpCode(200)
  block(@CurrentSession() s: SessionPrincipal, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.messaging.block(s.userId, id, s.sessionId);
  }

  @Get('unread')
  async unread(@CurrentSession() s: SessionPrincipal) {
    return { count: await this.messaging.unreadTotal(s.userId) };
  }

  @Get('can-message/:userId')
  canMessage(@CurrentSession() s: SessionPrincipal, @Param('userId', new ParseUUIDPipe()) userId: string) {
    return this.messaging.canMessage(s.userId, userId);
  }

  @Get('settings')
  settings(@CurrentSession() s: SessionPrincipal) {
    return this.messaging.settings(s.userId);
  }

  @Patch('settings')
  updateSettings(@CurrentSession() s: SessionPrincipal, @Body() body: MessagingSettingsDto) {
    return this.messaging.updateSettings(s.userId, body, s.sessionId);
  }

  @Post('heartbeat')
  @HttpCode(200)
  heartbeat(@CurrentSession() s: SessionPrincipal) {
    return this.messaging.heartbeat(s.userId);
  }
}
