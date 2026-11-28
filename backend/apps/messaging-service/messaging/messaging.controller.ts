import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseFilters,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';

import { CurrentSession } from '../../identity-service/auth/session/session.decorators';
import type { SessionPrincipal } from '../../identity-service/auth/session/session.types';
import {
  DeleteMessageDto,
  DeclineDto,
  EditMessageDto,
  InboxQueryDto,
  MessagingSettingsDto,
  ReadDto,
  ReportDto,
  SendMessageDto,
  StartConversationDto,
  ThreadQueryDto,
  TypingDto,
} from './dto/messaging.dto';
import { AttachmentTooLargeFilter, TempUploadCleanupInterceptor } from '../../post-service/post/attachments/upload-cleanup';
import { MESSAGE_ATTACHMENT } from './messaging-attachment-policy';
import type { IncomingChatFile } from './messaging-attachment-policy';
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
    return this.messaging.send(s.userId, id, { ...body, attachmentIds: body.attachmentIds });
  }

  @Patch('conversations/:id/messages/:messageId')
  edit(
    @CurrentSession() s: SessionPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('messageId', new ParseUUIDPipe()) messageId: string,
    @Body() body: EditMessageDto,
  ) {
    return this.messaging.editMessage(s.userId, id, messageId, body.body, s.sessionId);
  }

  @Delete('conversations/:id/messages/:messageId')
  @HttpCode(200)
  remove(
    @CurrentSession() s: SessionPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('messageId', new ParseUUIDPipe()) messageId: string,
    @Body() body: DeleteMessageDto,
  ) {
    return this.messaging.deleteMessage(s.userId, id, messageId, body.scope, s.sessionId);
  }

  @Post('conversations/:id/attachments')
  @UseFilters(AttachmentTooLargeFilter)
  @UseInterceptors(
    FileInterceptor(MESSAGE_ATTACHMENT.FIELD, {
      limits: { fileSize: MESSAGE_ATTACHMENT.MAX_BYTES, files: 1 },
    }),
    TempUploadCleanupInterceptor,
  )
  async uploadAttachment(
    @CurrentSession() s: SessionPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @UploadedFile() file: IncomingChatFile | undefined,
  ) {
    return { attachment: await this.messaging.uploadAttachment(s.userId, id, file) };
  }

  @Get('conversations/:id/attachments/:attachmentId/file')
  async downloadAttachment(
    @CurrentSession() s: SessionPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('attachmentId', new ParseUUIDPipe()) attachmentId: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    const file = await this.messaging.downloadAttachment(s.userId, id, attachmentId);
    response.set({ 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' });
    return new StreamableFile(file.content, {
      type: file.contentType,
      length: file.sizeBytes,
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
    });
  }

  @Post('conversations/:id/mute')
  @HttpCode(200)
  mute(@CurrentSession() s: SessionPrincipal, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.messaging.toggleFlag(s.userId, id, 'muted');
  }

  @Post('conversations/:id/archive')
  @HttpCode(200)
  archive(@CurrentSession() s: SessionPrincipal, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.messaging.toggleFlag(s.userId, id, 'archived');
  }

  @Post('conversations/:id/typing')
  @HttpCode(200)
  typing(
    @CurrentSession() s: SessionPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: TypingDto,
  ) {
    return this.messaging.typing(s.userId, id, body.typing);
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
