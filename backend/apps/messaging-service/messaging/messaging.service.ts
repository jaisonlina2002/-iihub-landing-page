import { createReadStream } from 'node:fs';
import { randomUUID } from 'node:crypto';

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import Redis from 'ioredis';

import { AuditService } from '../../../libs/audit/audit.service';
import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { decodeCursor, encodeCursor } from '../../../libs/common/keyset-cursor';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { Prisma } from '../../../libs/database/generated/prisma/client';
import { RateLimitService } from '../../../libs/rate-limit/rate-limit.service';
import { OBJECT_STORAGE, type ObjectStorage } from '../../../libs/storage/object-storage';
import { NotificationsGateway } from '../../notification-service/notifications/notifications.gateway';
import { NotificationsService } from '../../notification-service/notifications/notifications.service';
import { RelationshipsService } from '../../relationship-service/relationships/relationships.service';
import {
  ACCEPTED_TEXT,
  CANNOT_MESSAGE,
  CHAT_EVENTS,
  DECLINE_TEXT,
  DELETED_MESSAGE_BODY,
  INBOX_LIMIT_DEFAULT,
  INBOX_LIMIT_MAX,
  MESSAGE_EDIT_WINDOW_MS,
  PRESENCE_TTL_SECONDS,
  REPORT_SNAPSHOT_MAX,
  REQUEST_ASK_MAX,
  THREAD_LIMIT_DEFAULT,
  THREAD_LIMIT_MAX,
  type DeclineReason,
  type DmPolicy,
  type Purpose,
  type ReportReason,
  type SenderScope,
} from './messaging.constants';
import { MessagingContextService, type ContextCard, type TrustFact } from './messaging-context.service';
import { isMinorOrUnknown, maySend, messageMode, type MessageMode, type PolicyPerson } from './messaging-policy';
import { checkMessage } from './safety-shield';
import {
  inspectChatUpload,
  MESSAGE_ATTACHMENT,
  MESSAGE_ATTACHMENT_ERRORS,
  type IncomingChatFile,
} from './messaging-attachment-policy';
import { uuidv7 } from './uuidv7';

/** Per-person limits (spec §6.3), keyed by the person, never the IP. */
export const LIMITS = {
  SEND_PER_MINUTE: 20,
  NEW_STRANGER_PER_DAY: 10,
  REPORTS_PER_DAY: 20,
  /** Shield hits to different recipients in a day before cold outreach is paused for 24 h. */
  SHIELD_HITS_PER_DAY: 3,
} as const;

const DAY = 24 * 60 * 60;
const PREVIEW_MAX = 120;

type ConvState = 'request' | 'open' | 'declined' | 'expired';

interface PersonRow extends PolicyPerson {
  fullName: string;
  username: string;
  avatarUrl: string | null;
  accountRole: string[];
}

/** A person as a chat shows them: public identity only; a deleted account is anonymous. */
export interface ChatPerson {
  id: string;
  name: string;
  username: string | null;
  avatarUrl: string | null;
  deleted: boolean;
}

export interface MessageAttachmentView {
  id: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  createdAt: Date;
}

export interface MessageView {
  id: string;
  conversationId: string;
  mine: boolean;
  /** Only on the sender's own messages, so the browser can match its optimistic copy. */
  clientMsgId: string | null;
  kind: 'text' | 'notice';
  body: string;
  /** Shield warnings for the reader (payment_ask, short_link); off_platform only on a held message. */
  flags: string[];
  /** The sender's own message that the shield kept from the recipient. */
  held: boolean;
  createdAt: Date;
  /** True once the sender edited the text inside the 60-second window. */
  edited: boolean;
  /** True when the message was unsent for everyone. */
  deleted: boolean;
  /** Files shared with this message (always clean/scanned). */
  attachments: MessageAttachmentView[];
}

export interface InboxItem {
  id: string;
  state: ConvState;
  purpose: string | null;
  /** A request waiting for MY answer. */
  requestToMe: boolean;
  other: ChatPerson;
  lastMessage: { body: string; mine: boolean; kind: string; at: Date } | null;
  unread: number;
  lastMessageAt: Date | null;
}

export interface ReplyWindow {
  replyDays: number;
  weeklySlots: number;
  slotsLeft: number;
  /** When the slots are full: the Monday they open again. */
  opensAgain: string | null;
}

const PERSON_SELECT = {
  id: true,
  fullName: true,
  username: true,
  avatarUrl: true,
  accountState: true,
  emailVerified: true,
  deletedAt: true,
  dateOfBirth: true,
  accountRole: true,
} as const;

const tooMany = (message: string, retryAfter: number) =>
  new HttpException({ statusCode: 429, message, retryAfter }, HttpStatus.TOO_MANY_REQUESTS);

const isUnique = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

/** The Monday (UTC date) that starts the week `now` is in. */
export function weekStart(now: Date): Date {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const back = (d.getUTCDay() + 6) % 7; // Monday = 0
  d.setUTCDate(d.getUTCDate() - back);
  return d;
}

/**
 * Messaging, Phase 1 + 2 (docs/features/direct-messaging-spec.md).
 *
 * Writes go to Postgres FIRST, in one transaction per send; the live events
 * (chat:*) are only the fan-out, on each person's existing notifications
 * socket. A send carries a client-generated id, so a resend after a network
 * flap returns the first row instead of a duplicate. Who may message whom is
 * decided only by messageMode() (messaging-policy.ts).
 */
@Injectable()
export class MessagingService {
  private readonly logger = new Logger(MessagingService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    private readonly rateLimit: RateLimitService,
    private readonly context: MessagingContextService,
    @Optional() private readonly audit?: AuditService,
    @Optional() private readonly gateway?: NotificationsGateway,
    @Optional() private readonly notifications?: NotificationsService,
    @Optional() private readonly relationships?: RelationshipsService,
  ) {}

  // ------------------------------------------------------------------ rules

  private async people(ids: string[]): Promise<Map<string, PersonRow>> {
    const rows = await this.prisma.user.findMany({ where: { id: { in: ids } }, select: PERSON_SELECT });
    return new Map(rows.map((r) => [r.id, r as PersonRow]));
  }

  /** Connected / blocked between two people, and the recipient's policy. */
  private async pairFacts(senderId: string, recipientId: string) {
    const [links, settings] = await Promise.all([
      this.prisma.userConnection.findMany({
        where: {
          status: { in: ['accepted', 'blocked'] },
          OR: [
            { requesterId: senderId, addresseeId: recipientId },
            { requesterId: recipientId, addresseeId: senderId },
          ],
        },
        select: { status: true },
      }),
      this.prisma.messagingSettings.findUnique({ where: { userId: recipientId }, select: { dmPolicy: true } }),
    ]);
    return {
      connected: links.some((l) => l.status === 'accepted'),
      blocked: links.some((l) => l.status === 'blocked'),
      recipientPolicy: (settings?.dmPolicy as DmPolicy | undefined) ?? null,
    };
  }

  private async modeFor(sender: PersonRow, recipient: PersonRow): Promise<{ mode: MessageMode; connected: boolean }> {
    const facts = await this.pairFacts(sender.id, recipient.id);
    return { mode: messageMode(sender, recipient, facts), connected: facts.connected };
  }

  private chatPerson(person: PersonRow | undefined, id: string): ChatPerson {
    if (!person || person.deletedAt || person.accountState === 'deleted') {
      return { id, name: 'Deleted account', username: null, avatarUrl: null, deleted: true };
    }
    return { id, name: person.fullName, username: person.username, avatarUrl: person.avatarUrl ?? null, deleted: false };
  }

  /** The thread, if `me` is in it; otherwise 404 (never 403: ids cannot be probed). */
  private async participantThread(me: string, conversationId: string) {
    const [conversation, participant] = await Promise.all([
      this.prisma.conversation.findUnique({ where: { id: conversationId } }),
      this.prisma.conversationParticipant.findUnique({
        where: { conversationId_userId: { conversationId, userId: me } },
      }),
    ]);
    if (!conversation || !participant) throw new NotFoundException('Conversation not found.');
    const otherId = conversation.userLowId === me ? conversation.userHighId : conversation.userLowId;
    return { conversation, participant, otherId };
  }

  // ---------------------------------------------------------- unread (Redis)

  private unreadKey(userId: string) {
    return `chat:unread:${userId}`;
  }

  /** The bar badge: Redis, rebuilt from the participant rows when missing. */
  async unreadTotal(userId: string): Promise<number> {
    const cached = await this.redis.get(this.unreadKey(userId)).catch(() => null);
    if (cached !== null && Number.isFinite(Number(cached))) return Math.max(0, Number(cached));
    return this.refreshUnread(userId);
  }

  async refreshUnread(userId: string): Promise<number> {
    const sum = await this.prisma.conversationParticipant.aggregate({
      where: { userId, hidden: false, archived: false, muted: false },
      _sum: { unreadCount: true },
    });
    const total = sum._sum.unreadCount ?? 0;
    await this.redis.set(this.unreadKey(userId), String(total), 'EX', DAY).catch(() => undefined);
    return total;
  }

  private async adjustUnread(userId: string, delta: number): Promise<number> {
    if (delta === 0) return this.unreadTotal(userId);
    try {
      const exists = await this.redis.exists(this.unreadKey(userId));
      if (exists) {
        const next = await this.redis.incrby(this.unreadKey(userId), delta);
        if (next >= 0) return next;
      }
    } catch {
      // Redis down: fall through to the database.
    }
    return this.refreshUnread(userId);
  }

  private emit(userId: string, event: string, payload: unknown) {
    try {
      this.gateway?.emitEvent(userId, event, payload);
    } catch (error) {
      this.logger.warn(`chat.emit.failed event=${event} reason=${(error as Error).message.slice(0, 80)}`);
    }
  }

  private async pushUnread(userId: string, total?: number) {
    this.emit(userId, CHAT_EVENTS.UNREAD, { count: total ?? (await this.unreadTotal(userId)) });
  }

  // ------------------------------------------------------------ views

  private view(row: {
    id: string;
    conversationId: string;
    senderId: string;
    clientMsgId: string;
    kind: string;
    body: string;
    held: boolean;
    flags: string[];
    createdAt: Date;
    editedAt?: Date | null;
    deletedAt?: Date | null;
    attachments?: {
      id: string;
      fileName: string;
      contentType: string;
      sizeBytes: number;
      createdAt: Date;
    }[];
  }, viewerId: string): MessageView {
    const mine = row.senderId === viewerId;
    return {
      id: row.id,
      conversationId: row.conversationId,
      mine,
      clientMsgId: mine ? row.clientMsgId : null,
      kind: row.kind === 'notice' ? 'notice' : 'text',
      body: row.body,
      flags: mine ? row.flags.filter((f) => f === 'off_platform') : row.flags.filter((f) => f !== 'off_platform'),
      held: mine && row.held,
      createdAt: row.createdAt,
      edited: Boolean(row.editedAt),
      deleted: Boolean(row.deletedAt),
      attachments: (row.attachments ?? []).map((a) => ({
        id: a.id,
        fileName: a.fileName,
        contentType: a.contentType,
        sizeBytes: a.sizeBytes,
        createdAt: a.createdAt,
      })),
    };
  }

  // ------------------------------------------------------------ inbox

  async inbox(me: string, cursor?: string, limit = INBOX_LIMIT_DEFAULT): Promise<{ items: InboxItem[]; nextCursor: string | null }> {
    const take = Math.min(Math.max(limit, 1), INBOX_LIMIT_MAX);
    const after = cursor ? decodeCursor(cursor) : null;
    // Served by conversation_participants_inbox (user_id, last_message_at DESC, conversation_id DESC) WHERE hidden = false.
    const rows = await this.prisma.conversationParticipant.findMany({
      where: {
        userId: me,
        hidden: false,
        archived: false,
        lastMessageAt: { not: null },
        ...(after
          ? { OR: [{ lastMessageAt: { lt: after.at } }, { lastMessageAt: after.at, conversationId: { lt: after.id } }] }
          : {}),
      },
      orderBy: [{ lastMessageAt: 'desc' }, { conversationId: 'desc' }],
      take: take + 1,
    });
    const page = rows.slice(0, take);
    if (page.length === 0) return { items: [], nextCursor: null };

    const conversations = await this.prisma.conversation.findMany({ where: { id: { in: page.map((p) => p.conversationId) } } });
    const byId = new Map(conversations.map((c) => [c.id, c]));
    const otherIds = conversations.map((c) => (c.userLowId === me ? c.userHighId : c.userLowId));
    const lastIds = conversations.map((c) => c.lastMessageId).filter((id): id is string => Boolean(id));
    const [people, lasts, hidden] = await Promise.all([
      this.people(otherIds),
      lastIds.length ? this.prisma.message.findMany({ where: { id: { in: lastIds } } }) : Promise.resolve([]),
      lastIds.length
        ? this.prisma.messageDeletion.findMany({ where: { userId: me, messageId: { in: lastIds } }, select: { messageId: true } })
        : Promise.resolve([]),
    ]);
    const lastById = new Map(lasts.map((m) => [m.id, m]));
    const hiddenIds = new Set(hidden.map((h) => h.messageId));

    const items = page.flatMap((p): InboxItem[] => {
      const c = byId.get(p.conversationId);
      if (!c) return [];
      const otherId = c.userLowId === me ? c.userHighId : c.userLowId;
      const last = c.lastMessageId ? lastById.get(c.lastMessageId) : undefined;
      const visible =
        last &&
        !last.deletedAt &&
        !hiddenIds.has(last.id) &&
        !(last.held && last.senderId !== me) &&
        !(p.clearedBefore && last.createdAt <= p.clearedBefore);
      return [
        {
          id: c.id,
          state: c.state as ConvState,
          purpose: c.purpose,
          requestToMe: c.state === 'request' && c.initiatorId !== me,
          other: this.chatPerson(people.get(otherId), otherId),
          lastMessage: visible
            ? {
                body: last.body.replace(/\s+/g, ' ').slice(0, PREVIEW_MAX),
                mine: last.senderId === me,
                kind: last.kind,
                at: last.createdAt,
              }
            : null,
          unread: p.unreadCount,
          lastMessageAt: p.lastMessageAt,
        },
      ];
    });
    const lastRow = page[page.length - 1];
    return {
      items,
      nextCursor: rows.length > take && lastRow?.lastMessageAt ? encodeCursor(lastRow.lastMessageAt, lastRow.conversationId) : null,
    };
  }

  // ------------------------------------------------------------ thread

  async thread(me: string, conversationId: string, query: { before?: string; after?: string; limit?: number } = {}) {
    const { conversation, participant, otherId } = await this.participantThread(me, conversationId);
    const take = Math.min(Math.max(query.limit ?? THREAD_LIMIT_DEFAULT, 1), THREAD_LIMIT_MAX);
    const before = query.before ? decodeCursor(query.before) : null;
    const after = query.after ? decodeCursor(query.after) : null;

    const where: Prisma.MessageWhereInput = {
      conversationId,
      deletedAt: null,
      // Delete-for-me rows are per participant, so pagination stays stable.
      deletions: { none: { userId: me } },
      // Held messages reach only their sender.
      NOT: { held: true, senderId: { not: me } },
      ...(participant.clearedBefore ? { createdAt: { gt: participant.clearedBefore } } : {}),
    };
    const and: Prisma.MessageWhereInput[] = [];
    if (before) and.push({ OR: [{ createdAt: { lt: before.at } }, { createdAt: before.at, id: { lt: before.id } }] });
    if (after) and.push({ OR: [{ createdAt: { gt: after.at } }, { createdAt: after.at, id: { gt: after.id } }] });

    // messages_thread (conversation_id, created_at DESC, id DESC).
    const rows = await this.prisma.message.findMany({
      where: and.length ? { AND: [where, ...and] } : where,
      orderBy: after ? [{ createdAt: 'asc' }, { id: 'asc' }] : [{ createdAt: 'desc' }, { id: 'desc' }],
      take: take + 1,
      include: {
        attachments: {
          where: { scanStatus: 'clean' },
          select: { id: true, fileName: true, contentType: true, sizeBytes: true, createdAt: true },
        },
      },
    });
    const more = rows.length > take;
    const page = rows.slice(0, take);
    const ordered = after ? page : [...page].reverse(); // always oldest -> newest
    const oldest = ordered[0];

    const [people, otherParticipant, header] = await Promise.all([
      this.people([me, otherId]),
      this.prisma.conversationParticipant.findUnique({
        where: { conversationId_userId: { conversationId, userId: otherId } },
        select: { lastReadMessageId: true },
      }),
      this.header(me, otherId, conversation),
    ]);
    const meRow = people.get(me);
    const otherRow = people.get(otherId);
    let canReply = false;
    if (meRow && otherRow) {
      const { mode } = await this.modeFor(meRow, otherRow);
      canReply = maySend(conversation.state as ConvState, mode);
    }

    return {
      conversation: {
        id: conversation.id,
        state: conversation.state as ConvState,
        purpose: conversation.purpose,
        declineReason: conversation.declineReason,
        requestToMe: conversation.state === 'request' && conversation.initiatorId !== me,
        initiatedByMe: conversation.initiatorId === me,
        createdAt: conversation.createdAt,
        canReply,
        other: this.chatPerson(otherRow, otherId),
        /** The other person's read pointer, for the read ticks. */
        otherReadUpTo: otherParticipant?.lastReadMessageId ?? null,
        ...header,
      },
      messages: ordered.map((m) => this.view(m, me)),
      // Only for the newest-first page: where "load older" continues.
      olderCursor: !after && more && oldest ? encodeCursor(oldest.createdAt, oldest.id) : null,
    };
  }

  private async header(
    me: string,
    otherId: string,
    conversation: { contextType: string | null; contextId: string | null },
  ): Promise<{ trust: TrustFact[]; context: ContextCard | null; online: boolean | null; replyWindow: ReplyWindow | null }> {
    const [trust, context, online, replyWindow] = await Promise.all([
      this.context.trustStrip(me, otherId),
      this.context.contextCard(me, conversation.contextType, conversation.contextId),
      this.presenceOf(me, otherId),
      this.replyWindow(otherId),
    ]);
    return { trust, context, online, replyWindow };
  }

  // ------------------------------------------------------------ send

  /**
   * One message into an existing thread. Idempotent on (sender, clientMsgId):
   * a resend returns the first row and changes nothing.
   */
  async send(me: string, conversationId: string, input: { clientMsgId: string; body?: string; attachmentIds?: string[] }): Promise<MessageView> {
    const body = (input.body ?? '').trim();
    if (!body && !(input.attachmentIds?.length)) throw new BadRequestException('Write a message or attach a file first.');

    const existing = await this.prisma.message.findUnique({
      where: { senderId_clientMsgId: { senderId: me, clientMsgId: input.clientMsgId } },
    });
    if (existing) {
      if (existing.conversationId !== conversationId) throw new ConflictException('That message id was already used.');
      return this.view(existing, me);
    }

    const { conversation, otherId } = await this.participantThread(me, conversationId);
    const people = await this.people([me, otherId]);
    const sender = people.get(me);
    const recipient = people.get(otherId);
    if (!sender || !recipient) throw new ForbiddenException(CANNOT_MESSAGE);
    const { mode, connected } = await this.modeFor(sender, recipient);
    if (!maySend(conversation.state as ConvState, mode)) throw new ForbiddenException(CANNOT_MESSAGE);

    await this.checkSendLimit(me);
    const attachmentIds = input.attachmentIds ?? [];
    if (attachmentIds.length > MESSAGE_ATTACHMENT.MAX_PER_MESSAGE) {
      throw new BadRequestException(`A message can carry at most ${MESSAGE_ATTACHMENT.MAX_PER_MESSAGE} files.`);
    }
    if (attachmentIds.length) {
      const count = await this.prisma.messageAttachment.count({
        where: { id: { in: attachmentIds }, conversationId, uploaderId: me, messageId: null, scanStatus: { in: ['pending', 'clean'] } },
      });
      if (count !== new Set(attachmentIds).size) throw new BadRequestException('One of those files is no longer available.');
    }
    return this.deliver(conversation.id, sender, recipient, connected, input.clientMsgId, body, 'text', attachmentIds);
  }

  /** Toggle a per-participant chat flag and refresh the caller's lists. */
  async toggleFlag(me: string, conversationId: string, flag: 'muted' | 'archived') {
    await this.participantThread(me, conversationId);
    const current = await this.prisma.conversationParticipant.findUnique({
      where: { conversationId_userId: { conversationId, userId: me } },
      select: { muted: true, archived: true },
    });
    if (!current) throw new NotFoundException('Conversation not found.');
    const value = !current[flag];
    await this.prisma.conversationParticipant.update({
      where: { conversationId_userId: { conversationId, userId: me } },
      data: { [flag]: value },
    });
    this.emit(me, CHAT_EVENTS.CONVERSATION, { conversationId, [flag]: value });
    await this.pushUnread(me, await this.refreshUnread(me));
    return { conversationId, [flag]: value };
  }

  /** Validate and store a chat file in quarantine until ClamAV marks it clean. */
  async uploadAttachment(me: string, conversationId: string, file: IncomingChatFile | undefined) {
    await this.participantThread(me, conversationId);
    const checked = await inspectChatUpload(file);
    const storageRef = randomUUID();
    await this.storage.put('quarantine', storageRef, createReadStream(file!.path));
    const row = await this.prisma.messageAttachment.create({
      data: {
        id: randomUUID(),
        conversationId,
        uploaderId: me,
        fileName: checked.displayFilename,
        contentType: checked.mime,
        sizeBytes: file!.size,
        storageRef,
        scanStatus: 'pending',
      },
    });
    return {
      id: row.id,
      fileName: row.fileName,
      contentType: row.contentType,
      sizeBytes: row.sizeBytes,
      scanStatus: row.scanStatus,
      createdAt: row.createdAt,
    };
  }

  /** Only the two participants can read a chat file, and only clean files. */
  async downloadAttachment(me: string, conversationId: string, attachmentId: string) {
    await this.participantThread(me, conversationId);
    const row = await this.prisma.messageAttachment.findFirst({
      where: { id: attachmentId, conversationId, scanStatus: 'clean' },
    });
    if (!row) throw new NotFoundException(MESSAGE_ATTACHMENT_ERRORS.UNSUPPORTED);
    return {
      fileName: row.fileName,
      contentType: row.contentType,
      sizeBytes: row.sizeBytes,
      content: await this.storage.read('clean', row.storageRef),
    };
  }

  /** Relay a typing signal to the other participant only, scoped to the thread. */
  async typing(me: string, conversationId: string, typing: boolean) {
    const { otherId } = await this.participantThread(me, conversationId);
    const key = `chat:typing:${conversationId}:${me}`;
    try {
      if (typing) await this.redis.set(key, '1', 'EX', 5);
      else await this.redis.del(key);
    } catch {
      // The live signal is best effort; the message itself is the source of truth.
    }
    this.emit(otherId, CHAT_EVENTS.TYPING, { conversationId, userId: me, typing });
    return { ok: true };
  }

  /** Edit your own message, only inside the 60-second window. */
  async editMessage(me: string, conversationId: string, messageId: string, body: string, sessionId?: string): Promise<MessageView> {
    const text = body.trim();
    if (!text) throw new BadRequestException('Write a message first.');
    const { otherId } = await this.participantThread(me, conversationId);
    const row = await this.prisma.message.findFirst({ where: { id: messageId, conversationId } });
    if (!row || row.deletedAt || row.senderId !== me) throw new NotFoundException('Message not found.');
    const age = Date.now() - row.createdAt.getTime();
    if (age > MESSAGE_EDIT_WINDOW_MS || age < -1000) throw new BadRequestException('You can only edit a message for 60 seconds after sending it.');

    const updated = await this.prisma.message.update({
      where: { id: messageId },
      data: { body: text, editedAt: new Date() },
    });
    const mine = this.view(updated, me);
    this.emit(me, CHAT_EVENTS.EDITED, { conversationId, message: mine });
    this.emit(otherId, CHAT_EVENTS.EDITED, { conversationId, message: this.view(updated, otherId) });
    await this.audit?.logAction({
      actorId: me,
      actorType: 'user',
      action: 'chat_message_edit',
      entityType: 'message',
      entityId: messageId,
      sessionId,
    });
    return mine;
  }

  /** Delete for me (per-user hide) or unsent for everyone (sender only). */
  async deleteMessage(
    me: string,
    conversationId: string,
    messageId: string,
    scope: 'for_me' | 'for_everyone',
    sessionId?: string,
  ): Promise<{ messageId: string; scope: 'for_me' | 'for_everyone' }> {
    const { otherId } = await this.participantThread(me, conversationId);
    const row = await this.prisma.message.findFirst({ where: { id: messageId, conversationId } });
    if (!row || row.deletedAt) throw new NotFoundException('Message not found.');

    if (scope === 'for_me') {
      await this.prisma.messageDeletion.upsert({
        where: { messageId_userId: { messageId, userId: me } },
        create: { messageId, userId: me },
        update: {},
      });
      this.emit(me, CHAT_EVENTS.DELETED, { conversationId, messageId, scope });
      await this.audit?.logAction({
        actorId: me,
        actorType: 'user',
        action: 'chat_message_delete_for_me',
        entityType: 'message',
        entityId: messageId,
        sessionId,
      });
      return { messageId, scope };
    }

    if (row.senderId !== me) throw new ForbiddenException('You can only unsend your own message.');
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.messageDeletion.deleteMany({ where: { messageId } });
      return tx.message.update({
        where: { id: messageId },
        data: { body: DELETED_MESSAGE_BODY, held: false, flags: [], deletedAt: new Date() },
      });
    });
    const mine = this.view(updated, me);
    this.emit(me, CHAT_EVENTS.DELETED, { conversationId, message: mine, scope });
    this.emit(otherId, CHAT_EVENTS.DELETED, { conversationId, message: this.view(updated, otherId), scope });
    // Keep the shared preview pointing at a message that still exists for both.
    await this.refreshLastMessage(conversationId);
    await this.audit?.logAction({
      actorId: me,
      actorType: 'user',
      action: 'chat_message_unsend',
      entityType: 'message',
      entityId: messageId,
      sessionId,
    });
    return { messageId, scope };
  }

  /** Repoint the conversation preview after an unsend. */
  private async refreshLastMessage(conversationId: string) {
    const last = await this.prisma.message.findFirst({
      where: { conversationId, deletedAt: null },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { id: true, createdAt: true },
    });
    await this.prisma.conversation.update({
      where: { id: conversationId },
      data: { lastMessageId: last?.id ?? null, lastMessageAt: last?.createdAt ?? null },
    });
  }

  private async checkSendLimit(me: string) {
    const limit = await this.rateLimit.checkLimit(`rate:chat-send:${me}`, LIMITS.SEND_PER_MINUTE, 60);
    if (!limit.allowed) throw tooMany('You are sending messages too quickly. Wait a moment.', limit.retryAfter);
  }

  /**
   * The write path of every message: shield, one transaction (message,
   * conversation, both participant rows), then the unread cache and the live
   * events. Returns the sender's view.
   */
  private async deliver(
    conversationId: string,
    sender: PersonRow,
    recipient: PersonRow,
    connected: boolean,
    clientMsgId: string,
    body: string,
    kind: 'text' | 'notice',
    attachmentIds: string[] = [],
  ): Promise<MessageView> {
    const shield =
      kind === 'text'
        ? checkMessage({ body, connected, recipientMinorOrUnknown: isMinorOrUnknown(recipient) })
        : { flags: [], held: false };
    if (shield.flags.length) await this.noteShieldHit(sender.id, recipient.id, connected);

    const id = uuidv7();
    let row;
    try {
      row = await this.prisma.$transaction(async (tx) => {
        const created = await tx.message.create({
          data: {
            id,
            conversationId,
            senderId: sender.id,
            clientMsgId,
            kind,
            body,
            held: shield.held,
            flags: shield.flags,
            ...(attachmentIds.length ? { attachments: { connect: attachmentIds.map((fileId) => ({ id: fileId })) } } : {}),
          },
          include: {
            attachments: {
              select: { id: true, fileName: true, contentType: true, sizeBytes: true, createdAt: true },
            },
          },
        });
        await tx.conversation.update({
          where: { id: conversationId },
          data: { lastMessageId: created.id, lastMessageAt: created.createdAt },
        });
        await tx.conversationParticipant.update({
          where: { conversationId_userId: { conversationId, userId: sender.id } },
          data: { lastMessageAt: created.createdAt, hidden: false, lastReadMessageId: created.id },
        });
        if (!shield.held) {
          await tx.conversationParticipant.update({
            where: { conversationId_userId: { conversationId, userId: recipient.id } },
            data: { lastMessageAt: created.createdAt, hidden: false, unreadCount: { increment: 1 } },
          });
        }
        return created;
      });
    } catch (error) {
      // The same send raced itself (two tabs, a retry): the first one wins.
      if (isUnique(error)) {
        const first = await this.prisma.message.findUnique({
          where: { senderId_clientMsgId: { senderId: sender.id, clientMsgId } },
        });
        if (first) return this.view(first, sender.id);
      }
      throw error;
    }

    const mine = this.view(row, sender.id);
    this.emit(sender.id, CHAT_EVENTS.MESSAGE, mine);
    if (!shield.held) {
      this.emit(recipient.id, CHAT_EVENTS.MESSAGE, this.view(row, recipient.id));
      const total = await this.adjustUnread(recipient.id, 1);
      await this.pushUnread(recipient.id, total);
    }
    return mine;
  }

  /**
   * A shield hit counts toward a daily throttle: hits to 3 different
   * recipients in a day pause this person's cold outreach for 24 hours.
   * Only ids are kept (a Redis set with a 1-day TTL), never the text.
   */
  private async noteShieldHit(senderId: string, recipientId: string, connected: boolean) {
    if (connected) return;
    try {
      const key = `chat:shield:${senderId}`;
      await this.redis.sadd(key, recipientId);
      await this.redis.expire(key, DAY);
    } catch {
      // Throttle is best effort; the hold/flag itself already happened.
    }
  }

  private async shieldThrottled(senderId: string): Promise<boolean> {
    try {
      return (await this.redis.scard(`chat:shield:${senderId}`)) >= LIMITS.SHIELD_HITS_PER_DAY;
    } catch {
      return false;
    }
  }

  // ------------------------------------------------------------ start

  /**
   * Message a person: into the existing thread when there is one, otherwise a
   * new thread (connected) or a structured request (not connected, both
   * verified adults, recipient allows it).
   */
  async start(
    me: string,
    input: { userId: string; clientMsgId: string; body?: string; purpose?: Purpose; contextPostId?: string; attachmentIds?: string[] },
  ): Promise<{ conversationId: string; message: MessageView; state: ConvState }> {
    if (input.userId === me) throw new BadRequestException('You can’t message yourself.');
    const body = (input.body ?? '').trim();
    if (!body && !(input.attachmentIds?.length)) throw new BadRequestException('Write a message or attach a file first.');

    // A resend of the same first message: answer with what was stored.
    const replay = await this.prisma.message.findUnique({
      where: { senderId_clientMsgId: { senderId: me, clientMsgId: input.clientMsgId } },
    });
    if (replay) {
      const c = await this.prisma.conversation.findUnique({ where: { id: replay.conversationId }, select: { state: true } });
      return { conversationId: replay.conversationId, message: this.view(replay, me), state: (c?.state ?? 'open') as ConvState };
    }

    const people = await this.people([me, input.userId]);
    const sender = people.get(me);
    const recipient = people.get(input.userId);
    if (!sender || !recipient) throw new ForbiddenException(CANNOT_MESSAGE);
    const { mode, connected } = await this.modeFor(sender, recipient);
    if (mode === 'refuse') throw new ForbiddenException(CANNOT_MESSAGE);

    const [low, high] = me < input.userId ? [me, input.userId] : [input.userId, me];
    const existing = await this.prisma.conversation.findFirst({ where: { kind: 'direct', userLowId: low, userHighId: high } });

    if (existing) {
      if (existing.state === 'open') {
        const message = await this.send(me, existing.id, { clientMsgId: input.clientMsgId, body, attachmentIds: input.attachmentIds });
        return { conversationId: existing.id, message, state: 'open' };
      }
      if (existing.state === 'request') {
        throw new ConflictException(
          existing.initiatorId === me
            ? 'Your request is waiting for an answer.'
            : 'They sent you a request. Accept it to reply.',
        );
      }
      if (existing.state === 'declined' && existing.initiatorId === me) {
        throw new ForbiddenException('This person declined your request.');
      }
      // Expired (or declined the other way round): a fresh request or chat below.
    }

    const state: ConvState = mode === 'open' ? 'open' : 'request';
    if (state === 'request') {
      if (!input.purpose) throw new BadRequestException('Choose what your message is about.');
      if (body.length > REQUEST_ASK_MAX) throw new BadRequestException(`A first message can be up to ${REQUEST_ASK_MAX} characters.`);
      if (await this.shieldThrottled(me)) throw new ForbiddenException('New message requests are paused for 24 hours.');
      const window = await this.replyWindow(input.userId);
      if (window && window.slotsLeft <= 0) {
        throw new ConflictException('Their request slots for this week are full. Try again after they reopen on Monday.');
      }
      const limit = await this.rateLimit.checkLimit(`rate:chat-new:${me}`, LIMITS.NEW_STRANGER_PER_DAY, DAY);
      if (!limit.allowed) throw tooMany('You can start up to 10 new conversations a day with people you are not connected to.', limit.retryAfter);
    }
    await this.checkSendLimit(me);

    const contextPostId = input.contextPostId ? await this.visiblePostId(me, input.contextPostId) : null;
    const conversationId = existing?.id ?? uuidv7();
    try {
      await this.prisma.$transaction(async (tx) => {
        if (existing) {
          await tx.conversation.update({
            where: { id: existing.id },
            data: {
              state,
              initiatorId: me,
              purpose: state === 'request' ? input.purpose : null,
              declineReason: null,
              decidedAt: null,
              createdAt: new Date(),
              ...(contextPostId ? { contextType: 'post', contextId: contextPostId } : {}),
            },
          });
        } else {
          await tx.conversation.create({
            data: {
              id: conversationId,
              userLowId: low,
              userHighId: high,
              initiatorId: me,
              state,
              purpose: state === 'request' ? input.purpose : null,
              contextType: contextPostId ? 'post' : null,
              contextId: contextPostId,
            },
          });
          await tx.conversationParticipant.createMany({
            data: [
              { conversationId, userId: low },
              { conversationId, userId: high },
            ],
          });
        }
      });
    } catch (error) {
      // Both people started at once: the pair index lets one in; use that thread.
      if (isUnique(error)) return this.start(me, input);
      throw error;
    }

    const message = await this.deliver(conversationId, sender, recipient, connected, input.clientMsgId, body, 'text');
    if (state === 'request') {
      await this.useSlot(input.userId);
      await this.notify(recipient.id, 'message_request', 'New message request', `${sender.fullName} wants to talk`, me, conversationId);
    }
    this.emit(recipient.id, CHAT_EVENTS.CONVERSATION, { conversationId, state });
    return { conversationId, message, state };
  }

  private async visiblePostId(me: string, postId: string): Promise<string | null> {
    const card = await this.context.contextCard(me, 'post', postId);
    return card && card.available ? card.id : null;
  }

  // ------------------------------------------------------------ requests

  async accept(me: string, conversationId: string, sessionId?: string) {
    const { conversation, otherId } = await this.participantThread(me, conversationId);
    if (conversation.state !== 'request' || conversation.initiatorId === me) throw new ConflictException('There is no request to answer.');
    const updated = await this.prisma.conversation.updateMany({
      where: { id: conversationId, state: 'request' },
      data: { state: 'open', decidedAt: new Date() },
    });
    if (updated.count === 0) throw new ConflictException('This request was already answered.');
    await this.notice(me, otherId, conversationId, ACCEPTED_TEXT);
    await this.audit?.logAction({ actorId: me, actorType: 'user', action: 'chat_request_accept', entityType: 'conversation', entityId: conversationId, sessionId });
    await this.notify(otherId, 'message_request_answered', 'Your message request was accepted', undefined, me, conversationId);
    this.emit(otherId, CHAT_EVENTS.CONVERSATION, { conversationId, state: 'open' });
    this.emit(me, CHAT_EVENTS.CONVERSATION, { conversationId, state: 'open' });
    return { state: 'open' as const };
  }

  /** A polite, pre-written answer: the sender is never left without one (Promise 1). */
  async decline(me: string, conversationId: string, reason: DeclineReason, sessionId?: string) {
    const { conversation, otherId } = await this.participantThread(me, conversationId);
    if (conversation.state !== 'request' || conversation.initiatorId === me) throw new ConflictException('There is no request to answer.');
    const updated = await this.prisma.conversation.updateMany({
      where: { id: conversationId, state: 'request' },
      data: { state: 'declined', declineReason: reason, decidedAt: new Date() },
    });
    if (updated.count === 0) throw new ConflictException('This request was already answered.');
    await this.notice(me, otherId, conversationId, DECLINE_TEXT[reason]);
    // The request leaves the decliner's list.
    await this.prisma.conversationParticipant.update({
      where: { conversationId_userId: { conversationId, userId: me } },
      data: { hidden: true, unreadCount: 0 },
    });
    await this.pushUnread(me, await this.refreshUnread(me));
    await this.audit?.logAction({
      actorId: me,
      actorType: 'user',
      action: 'chat_request_decline',
      entityType: 'conversation',
      entityId: conversationId,
      sessionId,
      newValue: { reason },
    });
    await this.notify(otherId, 'message_request_answered', 'Your message request got a reply', undefined, me, conversationId);
    this.emit(otherId, CHAT_EVENTS.CONVERSATION, { conversationId, state: 'declined' });
    return { state: 'declined' as const };
  }

  /** A platform notice in the thread (accept, decline, expiry), from `fromId` to `toId`. */
  async notice(fromId: string, toId: string, conversationId: string, text: string): Promise<void> {
    const people = await this.people([fromId, toId]);
    const from = people.get(fromId);
    const to = people.get(toId);
    if (!from || !to) return;
    await this.deliver(conversationId, from, to, true, uuidv7(), text, 'notice');
  }

  // ------------------------------------------------------------ read / clear

  /** Moves my read pointer forward (never back) and zeroes my unread count. */
  async markRead(me: string, conversationId: string, upToId: string) {
    const { participant, otherId } = await this.participantThread(me, conversationId);
    const message = await this.prisma.message.findFirst({ where: { id: upToId, conversationId }, select: { id: true } });
    if (!message) throw new NotFoundException('Message not found.');
    // UUIDv7 ids sort by time, so "forward" is a string comparison.
    const forward = !participant.lastReadMessageId || upToId > participant.lastReadMessageId;
    const before = participant.unreadCount;
    await this.prisma.conversationParticipant.update({
      where: { conversationId_userId: { conversationId, userId: me } },
      data: {
        unreadCount: 0,
        ...(forward ? { lastReadMessageId: upToId, lastDeliveredMessageId: upToId } : {}),
      },
    });
    const total = await this.adjustUnread(me, -before);
    await this.pushUnread(me, total);
    if (forward) this.emit(otherId, CHAT_EVENTS.READ, { conversationId, userId: me, upToId });
    return { unread: total };
  }

  /** "Clear chat" for me only: one row update, the other person keeps their copy. */
  async clear(me: string, conversationId: string, sessionId?: string) {
    const { participant } = await this.participantThread(me, conversationId);
    await this.prisma.conversationParticipant.update({
      where: { conversationId_userId: { conversationId, userId: me } },
      data: { clearedBefore: new Date(), hidden: true, unreadCount: 0 },
    });
    const total = await this.adjustUnread(me, -participant.unreadCount);
    await this.pushUnread(me, total);
    await this.audit?.logAction({ actorId: me, actorType: 'user', action: 'chat_clear', entityType: 'conversation', entityId: conversationId, sessionId });
    return { cleared: true };
  }

  // ------------------------------------------------------------ safety

  /** A report with a copy of the recent messages; the audit row never carries the text. */
  async report(me: string, conversationId: string, input: { reason: ReportReason; note?: string }, sessionId?: string) {
    const { participant, otherId } = await this.participantThread(me, conversationId);
    const limit = await this.rateLimit.checkLimit(`rate:chat-report:${me}`, LIMITS.REPORTS_PER_DAY, DAY);
    if (!limit.allowed) throw tooMany('You have sent many reports today. Try again tomorrow.', limit.retryAfter);

    const recent = await this.prisma.message.findMany({
      where: {
        conversationId,
        NOT: { held: true, senderId: { not: me } },
        ...(participant.clearedBefore ? { createdAt: { gt: participant.clearedBefore } } : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: REPORT_SNAPSHOT_MAX,
      select: { id: true, senderId: true, kind: true, body: true, createdAt: true },
    });
    const id = uuidv7();
    await this.prisma.messageReport.create({
      data: {
        id,
        reporterId: me,
        reportedUserId: otherId,
        conversationId,
        reason: input.reason,
        note: input.note?.trim() || null,
        snapshot: recent.reverse().map((m) => ({ ...m, createdAt: m.createdAt.toISOString() })),
      },
    });
    await this.audit?.logAction({
      actorId: me,
      actorType: 'user',
      action: 'chat_report',
      entityType: 'message_report',
      entityId: id,
      sessionId,
      newValue: { reason: input.reason, messages: recent.length },
    });
    return { reported: true };
  }

  /**
   * Block from inside a chat. Silent: the blocked person is told nothing;
   * their next send is refused with the same answer as any refusal. Only the
   * blocker's own tabs close the thread, and it leaves the blocker's list.
   */
  async block(me: string, conversationId: string, sessionId?: string) {
    const { otherId } = await this.participantThread(me, conversationId);
    if (!this.relationships) throw new ConflictException('Blocking is not available right now.');
    await this.relationships.block(me, otherId);
    await this.prisma.conversationParticipant.update({
      where: { conversationId_userId: { conversationId, userId: me } },
      data: { hidden: true, unreadCount: 0 },
    });
    await this.pushUnread(me, await this.refreshUnread(me));
    await this.audit?.logAction({ actorId: me, actorType: 'user', action: 'chat_block', entityType: 'conversation', entityId: conversationId, sessionId });
    this.emit(me, CHAT_EVENTS.REVOKED, { conversationId });
    return { blocked: true };
  }

  // ------------------------------------------------------------ profile button

  /**
   * What the profile's Message button should do: open (chat), request (send a
   * structured request), or refuse (hide the button). Plus the existing
   * thread, if any, and the person's reply-window promise.
   */
  async canMessage(me: string, userId: string) {
    if (userId === me) return { mode: 'refuse' as MessageMode, conversationId: null, state: null, replyWindow: null };
    const people = await this.people([me, userId]);
    const sender = people.get(me);
    const recipient = people.get(userId);
    if (!sender || !recipient) return { mode: 'refuse' as MessageMode, conversationId: null, state: null, replyWindow: null };
    const { mode } = await this.modeFor(sender, recipient);
    if (mode === 'refuse') return { mode, conversationId: null, state: null, replyWindow: null };
    const [low, high] = me < userId ? [me, userId] : [userId, me];
    const existing = await this.prisma.conversation.findFirst({
      where: { kind: 'direct', userLowId: low, userHighId: high },
      select: { id: true, state: true },
    });
    return {
      mode,
      conversationId: existing?.id ?? null,
      state: (existing?.state ?? null) as ConvState | null,
      replyWindow: mode === 'request' ? await this.replyWindow(userId) : null,
    };
  }

  // ------------------------------------------------------------ settings, presence, reply window

  async settings(me: string) {
    const [row, user] = await Promise.all([
      this.prisma.messagingSettings.findUnique({ where: { userId: me } }),
      this.prisma.user.findUnique({ where: { id: me }, select: { accountRole: true } }),
    ]);
    return {
      dmPolicy: (row?.dmPolicy ?? 'connections') as DmPolicy,
      showPresence: row?.showPresence ?? false,
      emailAlerts: row?.emailAlerts ?? false,
      replyWindowEnabled: row?.replyWindowEnabled ?? false,
      replyDays: row?.replyDays ?? 3,
      weeklySlots: row?.weeklySlots ?? 10,
      readReceipts: row?.readReceipts ?? true,
      typingIndicators: row?.typingIndicators ?? true,
      suggestions: row?.suggestions ?? false,
      nudges: row?.nudges ?? false,
      focusedInbox: row?.focusedInbox ?? false,
      postContext: row?.postContext ?? true,
      senderScope: (row?.senderScope ?? 'connections') as SenderScope,
      autoArchiveDays: row?.autoArchiveDays ?? 0,
      /** The reply-window promise is offered to people with the Mentor persona. */
      isMentor: isMentor(user?.accountRole ?? []),
    };
  }

  async updateSettings(
    me: string,
    input: Partial<{
      dmPolicy: DmPolicy;
      showPresence: boolean;
      emailAlerts: boolean;
      replyWindowEnabled: boolean;
      replyDays: number;
      weeklySlots: number;
      readReceipts: boolean;
      typingIndicators: boolean;
      suggestions: boolean;
      nudges: boolean;
      focusedInbox: boolean;
      postContext: boolean;
      senderScope: SenderScope;
      autoArchiveDays: number;
    }>,
    sessionId?: string,
  ) {
    const before = await this.settings(me);
    if (input.replyWindowEnabled && !before.isMentor) {
      throw new BadRequestException('The reply-window promise is for people with the Mentor role on their profile.');
    }
    const data = {
      ...(input.dmPolicy !== undefined ? { dmPolicy: input.dmPolicy } : {}),
      ...(input.showPresence !== undefined ? { showPresence: input.showPresence } : {}),
      ...(input.emailAlerts !== undefined ? { emailAlerts: input.emailAlerts } : {}),
      ...(input.replyWindowEnabled !== undefined ? { replyWindowEnabled: input.replyWindowEnabled } : {}),
      ...(input.replyDays !== undefined ? { replyDays: input.replyDays } : {}),
      ...(input.weeklySlots !== undefined ? { weeklySlots: input.weeklySlots } : {}),
      ...(input.readReceipts !== undefined ? { readReceipts: input.readReceipts } : {}),
      ...(input.typingIndicators !== undefined ? { typingIndicators: input.typingIndicators } : {}),
      ...(input.suggestions !== undefined ? { suggestions: input.suggestions } : {}),
      ...(input.nudges !== undefined ? { nudges: input.nudges } : {}),
      ...(input.focusedInbox !== undefined ? { focusedInbox: input.focusedInbox } : {}),
      ...(input.postContext !== undefined ? { postContext: input.postContext } : {}),
      ...(input.senderScope !== undefined ? { senderScope: input.senderScope } : {}),
      ...(input.autoArchiveDays !== undefined ? { autoArchiveDays: input.autoArchiveDays } : {}),
    };
    await this.prisma.messagingSettings.upsert({
      where: { userId: me },
      create: { userId: me, ...data },
      update: { ...data, updatedAt: new Date() },
    });
    if (input.showPresence === false) await this.redis.del(`presence:${me}`).catch(() => undefined);
    const after = await this.settings(me);
    // A record of consent: which switches changed (privacy baseline rule 6).
    const { isMentor: _m1, ...oldValue } = before;
    const { isMentor: _m2, ...newValue } = after;
    await this.audit?.logAction({
      actorId: me,
      actorType: 'user',
      action: 'messaging_settings_change',
      entityType: 'messaging_settings',
      entityId: me,
      sessionId,
      oldValue,
      newValue,
    });
    return after;
  }

  /** "I am here": only stored for people who switched presence on. */
  async heartbeat(me: string) {
    const row = await this.prisma.messagingSettings.findUnique({ where: { userId: me }, select: { showPresence: true } });
    if (row?.showPresence) await this.redis.set(`presence:${me}`, '1', 'EX', PRESENCE_TTL_SECONDS).catch(() => undefined);
    return { ok: true };
  }

  /** Online status of `otherId` for `me`: only between connections, and only if they opted in. */
  private async presenceOf(me: string, otherId: string): Promise<boolean | null> {
    const [settings, connected] = await Promise.all([
      this.prisma.messagingSettings.findUnique({ where: { userId: otherId }, select: { showPresence: true } }),
      this.prisma.userConnection.findFirst({
        where: {
          status: 'accepted',
          OR: [
            { requesterId: me, addresseeId: otherId },
            { requesterId: otherId, addresseeId: me },
          ],
        },
        select: { id: true },
      }),
    ]);
    if (!settings?.showPresence || !connected) return null;
    return (await this.redis.exists(`presence:${otherId}`).catch(() => 0)) === 1;
  }

  private slotKey(userId: string, now: Date = new Date()) {
    return `chat:slots:${userId}:${weekStart(now).toISOString().slice(0, 10)}`;
  }

  /** The mentor's promise (spec S2), when they turned it on. */
  async replyWindow(userId: string, now: Date = new Date()): Promise<ReplyWindow | null> {
    const [row, user] = await Promise.all([
      this.prisma.messagingSettings.findUnique({ where: { userId } }),
      this.prisma.user.findUnique({ where: { id: userId }, select: { accountRole: true } }),
    ]);
    if (!row?.replyWindowEnabled || !isMentor(user?.accountRole ?? [])) return null;
    const used = Number((await this.redis.get(this.slotKey(userId, now)).catch(() => null)) ?? 0) || 0;
    const slotsLeft = Math.max(0, row.weeklySlots - used);
    const next = weekStart(now);
    next.setUTCDate(next.getUTCDate() + 7);
    return {
      replyDays: row.replyDays,
      weeklySlots: row.weeklySlots,
      slotsLeft,
      opensAgain: slotsLeft === 0 ? next.toISOString().slice(0, 10) : null,
    };
  }

  private async useSlot(userId: string) {
    try {
      const key = this.slotKey(userId);
      await this.redis.incr(key);
      await this.redis.expire(key, 8 * DAY);
    } catch {
      // A missed count only makes the promise more generous; never fails a request.
    }
  }

  private async notify(userId: string, type: string, title: string, body: string | undefined, actorId: string, conversationId: string) {
    if (!this.notifications) return;
    try {
      await this.notifications.write({
        userId,
        type,
        title,
        body,
        actorId,
        entityType: 'conversation',
        entityId: conversationId,
        eventId: this.notifications.eventIdFor(type, conversationId, userId, String(Date.now())),
      });
    } catch (error) {
      this.logger.warn(`notification.chat.failed type=${type} reason=${(error as Error).message.slice(0, 80)}`);
    }
  }
}

export function isMentor(roles: string[]): boolean {
  return roles.some((r) => r.trim().toLowerCase() === 'mentor');
}
