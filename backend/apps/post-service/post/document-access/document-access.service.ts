import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { AuditService } from '../../../../libs/audit/audit.service';
import { decodeCursor, encodeCursor } from '../../../../libs/common/keyset-cursor';
import { Prisma } from '../../../../libs/database/generated/prisma/client';
import { NotificationType } from '../../../notification-service/notifications/notification-types';
import { NotificationsService } from '../../../notification-service/notifications/notifications.service';
import { canViewPublished, viewerScope } from '../../../feed-service/posts/post-visibility';
import { PrismaService } from '../../../../libs/database/postgres/prisma.service';
import { ATTACHMENT_ERRORS, type AttachmentDownload, PostAttachmentsService } from '../attachments/post-attachments.service';
import { PostAccessService } from '../attachments/post-access.service';
import { NDA_ERRORS } from '../nda/nda.policy';
import { NdaService } from '../nda/nda.service';
import {
  type AccessRequestStatus,
  DOCUMENT_ACCESS_ERRORS,
  DOWNLOAD_TOKEN_TTL_SECONDS,
  grantIsLive,
  INBOX_LIMIT_DEFAULT,
  INBOX_LIMIT_MAX,
  mayRequestAccess,
  OWNER_NOTIFY_MAX,
  REREQUEST_COOLDOWN_MS,
} from './document-access.policy';
import { documentTokenKey, signDownloadToken, verifyDownloadToken } from './download-token';
import { PdfWatermarkError, readAll, watermarkPdf } from './pdf-watermark';

/** The token claim used when a manager downloads their own file. */
const OWNER_GRANT = 'owner';

export type AccessDecision = 'approve' | 'reject' | 'revoke';

/** Which statuses each decision may move a request from. */
const DECISION_FROM: Record<AccessDecision, AccessRequestStatus[]> = {
  approve: ['pending', 'rejected', 'revoked'],
  reject: ['pending'],
  revoke: ['approved'],
};
const DECISION_TO: Record<AccessDecision, AccessRequestStatus> = {
  approve: 'approved',
  reject: 'rejected',
  revoke: 'revoked',
};
const DECISION_AUDIT = {
  approve: 'document_access_approve',
  reject: 'document_access_reject',
  revoke: 'document_access_revoke',
} as const;
const DECISION_TITLE: Record<AccessDecision, string> = {
  approve: 'Your request for a file was approved',
  reject: 'Your request for a file was declined',
  revoke: 'Your access to a file was withdrawn',
};

export interface AccessRequestView {
  id: string;
  status: AccessRequestStatus;
  createdAt: Date;
  decidedAt: Date | null;
  /** When the requester may ask again after a decline or withdrawal; null otherwise. */
  canRequestAgainAt: Date | null;
}

export interface InboxItem extends AccessRequestView {
  post: { id: string; title: string | null };
  attachment: { id: string; fileName: string };
  /** Public identity only: the name and handle a reader already sees on the feed. */
  requester: { id: string; displayName: string; username: string | null; avatarUrl: string | null };
}

interface PublishedAttachment {
  id: string;
  postId: string;
  fileName: string;
  contentType: string;
  access: string;
  post: { id: string; postType: string; accountType: string; accountId: string; title: string | null; details: unknown };
}

export interface DocumentFile extends Omit<AttachmentDownload, 'content'> {
  content: AttachmentDownload['content'] | Buffer;
  watermarked: boolean;
}

/**
 * Document access control (Update 2):
 *
 *   reader   GET  access          what this file needs and where my request stands
 *            POST access-requests  ask (email-verified users only), notifies the owner
 *            POST download-token   once approved: a 30-minute signed token
 *            GET  /api/documents/download?token=  the file; a PDF is watermarked
 *   owner    GET  /api/document-access/requests  inbox, keyset-paged
 *            POST .../:id/approve | reject | revoke
 *
 * Every state change writes an audit row and notifies the other side; a
 * notification failure never fails the action.
 */
@Injectable()
export class DocumentAccessService {
  private readonly logger = new Logger(DocumentAccessService.name);
  private readonly tokenKey: Buffer;

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: PostAccessService,
    private readonly attachments: PostAttachmentsService,
    private readonly nda: NdaService,
    config: ConfigService,
    @Optional() private readonly audit?: AuditService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {
    this.tokenKey = documentTokenKey(
      config.get<string>('DOCUMENT_TOKEN_SECRET') || undefined,
      config.get<string>('JWT_SECRET') || undefined,
    );
  }

  // ---------------------------------------------------------------- reader

  async status(viewerId: string, postId: string, attachmentId: string) {
    const file = await this.findPublishedAttachment(postId, attachmentId, viewerId);
    const isManager = await this.access.canManage(viewerId, file.post);
    const row =
      file.access === 'on_request' && !isManager
        ? await this.prisma.documentAccessRequest.findUnique({
            where: { attachmentId_requesterId: { attachmentId, requesterId: viewerId } },
          })
        : null;
    return {
      access: file.access === 'on_request' ? 'on_request' : 'open',
      isManager,
      request: row ? toRequestView(row) : null,
    };
  }

  async request(viewerId: string, postId: string, attachmentId: string, sessionId?: string) {
    const file = await this.findPublishedAttachment(postId, attachmentId, viewerId);
    if (file.access !== 'on_request') throw new ConflictException(DOCUMENT_ACCESS_ERRORS.NOT_ON_REQUEST);
    if (await this.access.canManage(viewerId, file.post)) {
      throw new ConflictException(DOCUMENT_ACCESS_ERRORS.OWN_FILE);
    }
    // An IP-protected post's files need the NDA first: the signing gates
    // everything on the post, this request included (objective #5).
    if (!(await this.nda.unlocks(viewerId, file.post))) {
      throw new ForbiddenException(NDA_ERRORS.NDA_REQUIRED);
    }

    const requester = await this.prisma.user.findUnique({
      where: { id: viewerId },
      select: { emailVerified: true, accountState: true, deletedAt: true },
    });
    if (!requester || !mayRequestAccess(requester)) {
      throw new ForbiddenException(DOCUMENT_ACCESS_ERRORS.EMAIL_UNVERIFIED);
    }
    // A block either way with the post's account holder: the owner is never
    // asked by someone they blocked (or who blocked them).
    if (file.post.accountType === 'individual' && (await this.blockedEitherWay(viewerId, file.post.accountId))) {
      throw new ForbiddenException(DOCUMENT_ACCESS_ERRORS.NOT_ALLOWED);
    }

    const existing = await this.prisma.documentAccessRequest.findUnique({
      where: { attachmentId_requesterId: { attachmentId, requesterId: viewerId } },
    });
    // Asking again while pending or approved changes nothing (idempotent).
    if (existing && (existing.status === 'pending' || existing.status === 'approved')) {
      return { request: toRequestView(existing) };
    }
    if (existing && existing.decidedAt && Date.now() - existing.decidedAt.getTime() < REREQUEST_COOLDOWN_MS) {
      throw new ConflictException(DOCUMENT_ACCESS_ERRORS.COOLDOWN);
    }

    const now = new Date();
    let row;
    if (existing) {
      // Back to pending only from the state we read, so two clicks cannot both win.
      const { count } = await this.prisma.documentAccessRequest.updateMany({
        where: { id: existing.id, status: existing.status },
        data: { status: 'pending', decidedAt: null, decidedBy: null, updatedAt: now },
      });
      row = await this.prisma.documentAccessRequest.findUniqueOrThrow({ where: { id: existing.id } });
      if (count === 0) return { request: toRequestView(row) };
    } else {
      try {
        row = await this.prisma.documentAccessRequest.create({
          data: {
            attachmentId,
            postId,
            ownerAccountType: file.post.accountType,
            ownerAccountId: file.post.accountId,
            requesterId: viewerId,
          },
        });
      } catch (error) {
        // Two requests at once: the unique (attachment, requester) lets one in.
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          row = await this.prisma.documentAccessRequest.findUniqueOrThrow({
            where: { attachmentId_requesterId: { attachmentId, requesterId: viewerId } },
          });
          return { request: toRequestView(row) };
        }
        throw error;
      }
    }

    await this.audit?.logAction({
      actorId: viewerId,
      actorType: 'user',
      action: 'document_access_request',
      entityType: 'document_access_request',
      entityId: row.id,
      sessionId,
      newValue: { attachmentId, status: 'pending' },
    });
    await this.notifyOwners(file, viewerId, row.id, row.updatedAt);
    return { request: toRequestView(row) };
  }

  /** A 30-minute token for this person and file: needs a live grant, or to manage the post. */
  async issueToken(viewerId: string, postId: string, attachmentId: string) {
    const file = await this.findPublishedAttachment(postId, attachmentId, viewerId);
    let grant = OWNER_GRANT;
    if (!(await this.access.canManage(viewerId, file.post))) {
      // A gated post's files need the NDA before anything else (objective #5).
      if (!(await this.nda.unlocks(viewerId, file.post))) {
        throw new ForbiddenException(NDA_ERRORS.NDA_REQUIRED);
      }
      if (file.access !== 'on_request') throw new ConflictException(DOCUMENT_ACCESS_ERRORS.NOT_ON_REQUEST);
      const row = await this.prisma.documentAccessRequest.findUnique({
        where: { attachmentId_requesterId: { attachmentId, requesterId: viewerId } },
        select: { id: true, status: true },
      });
      if (!row || !grantIsLive(row.status)) throw new ForbiddenException(DOCUMENT_ACCESS_ERRORS.NOT_APPROVED);
      grant = row.id;
    }
    const exp = Math.floor(Date.now() / 1000) + DOWNLOAD_TOKEN_TTL_SECONDS;
    const token = signDownloadToken(this.tokenKey, { a: attachmentId, u: viewerId, r: grant, exp });
    return {
      token,
      expiresAt: new Date(exp * 1000),
      downloadUrl: `/api/documents/download?token=${encodeURIComponent(token)}`,
    };
  }

  /**
   * The file behind a token. Re-checks everything the token stood for at
   * issue time: same person, post still published, file still on request,
   * request still approved (or the caller still manages the post).
   */
  async download(viewerId: string, token: string, sessionId?: string): Promise<DocumentFile> {
    const claims = verifyDownloadToken(this.tokenKey, token, Math.floor(Date.now() / 1000));
    if (!claims || claims.u !== viewerId) throw new ForbiddenException(DOCUMENT_ACCESS_ERRORS.TOKEN_INVALID);

    const row = await this.prisma.postAttachment.findUnique({
      where: { id: claims.a },
      select: { id: true, postId: true },
    });
    if (!row) throw new NotFoundException(ATTACHMENT_ERRORS.NOT_FOUND);
    const file = await this.findPublishedAttachment(row.postId, row.id, viewerId);

    let watermarkFor: { username: string; traceId: string } | null = null;
    if (claims.r === OWNER_GRANT) {
      if (!(await this.access.canManage(viewerId, file.post))) {
        throw new ForbiddenException(DOCUMENT_ACCESS_ERRORS.TOKEN_INVALID);
      }
    } else {
      // Re-checked at download time, like the grant itself: a revoked NDA
      // takes effect on the next read (objective #5). A gated post's files
      // stay behind the NDA even when the file itself is open.
      if (!(await this.nda.unlocks(viewerId, file.post))) {
        throw new ForbiddenException(NDA_ERRORS.NDA_REQUIRED);
      }
      if (file.access === 'on_request') {
        const request = await this.prisma.documentAccessRequest.findFirst({
          where: { id: claims.r, attachmentId: file.id, requesterId: viewerId },
          select: { id: true, status: true, requester: { select: { username: true } } },
        });
        if (!request || !grantIsLive(request.status)) {
          throw new ForbiddenException(DOCUMENT_ACCESS_ERRORS.NOT_APPROVED);
        }
        watermarkFor = { username: request.requester.username ?? viewerId.slice(0, 8), traceId: request.id };
      }
    }
    // (an 'open' file on an ungated post: served through the feed anyway, unmarked.)

    const original = await this.attachments.readForGrant(file.postId, file.id);
    if (!watermarkFor || original.contentType !== 'application/pdf') {
      // Only PDFs can be stamped. Other kinds are still gated by the grant,
      // and the audit row below records who took a copy.
      await this.logDownload(viewerId, file.id, claims.r, false, sessionId);
      return { ...original, watermarked: false };
    }

    let stamped: Uint8Array;
    try {
      const bytes = await readAll(original.content);
      stamped = await watermarkPdf(bytes, { ...watermarkFor, at: new Date() });
    } catch (error) {
      if (error instanceof PdfWatermarkError) {
        this.logger.warn(`document.watermark.failed attachment=${file.id} reason=${error.message.slice(0, 80)}`);
        throw new UnprocessableEntityException(DOCUMENT_ACCESS_ERRORS.WATERMARK_FAILED);
      }
      throw error;
    }
    await this.logDownload(viewerId, file.id, claims.r, true, sessionId);
    const content = Buffer.from(stamped.buffer, stamped.byteOffset, stamped.byteLength);
    return {
      fileName: original.fileName,
      contentType: original.contentType,
      sizeBytes: content.length,
      content,
      watermarked: true,
    };
  }

  // ----------------------------------------------------------------- owner

  /** Requests for every account the caller manages, newest first, keyset-paged. */
  async inbox(viewerId: string, query: { status?: AccessRequestStatus; limit?: number; cursor?: string }) {
    const accounts = await this.access.managedAccounts(viewerId);
    if (accounts.length === 0) return { requests: [] as InboxItem[], nextCursor: null };

    const limit = Math.min(Math.max(query.limit ?? INBOX_LIMIT_DEFAULT, 1), INBOX_LIMIT_MAX);
    const status = query.status ?? 'pending';
    const after = query.cursor ? decodeCursor(query.cursor) : null;

    // Each (owner account, status) pair is one range of
    // document_access_requests_owner_inbox_idx; an admin has a handful at most.
    const where: Prisma.DocumentAccessRequestWhereInput = {
      AND: [
        { OR: accounts.map((a) => ({ ownerAccountType: a.accountType, ownerAccountId: a.accountId })) },
        { status },
        ...(after ? [{ OR: [{ createdAt: { lt: after.at } }, { createdAt: after.at, id: { lt: after.id } }] }] : []),
      ],
    };
    const rows = await this.prisma.documentAccessRequest.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      select: {
        id: true,
        status: true,
        createdAt: true,
        decidedAt: true,
        post: { select: { id: true, title: true } },
        attachment: { select: { id: true, fileName: true } },
        requester: { select: { id: true, fullName: true, username: true, avatarUrl: true } },
      },
    });

    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    return {
      requests: page.map(
        (r): InboxItem => ({
          ...toRequestView(r),
          post: r.post,
          attachment: r.attachment,
          requester: {
            id: r.requester.id,
            displayName: r.requester.fullName,
            username: r.requester.username ?? null,
            avatarUrl: r.requester.avatarUrl ?? null,
          },
        }),
      ),
      nextCursor: rows.length > limit && last ? encodeCursor(last.createdAt, last.id) : null,
    };
  }

  async decide(viewerId: string, requestId: string, decision: AccessDecision, sessionId?: string) {
    const row = await this.prisma.documentAccessRequest.findUnique({
      where: { id: requestId },
      select: {
        id: true,
        status: true,
        requesterId: true,
        attachmentId: true,
        post: { select: { id: true, accountType: true, accountId: true, title: true } },
      },
    });
    // Not yours and not there answer the same, so request ids cannot be probed.
    if (!row || !(await this.access.canManage(viewerId, row.post))) {
      throw new NotFoundException(DOCUMENT_ACCESS_ERRORS.REQUEST_NOT_FOUND);
    }

    const to = DECISION_TO[decision];
    const now = new Date();
    const { count } = await this.prisma.documentAccessRequest.updateMany({
      where: { id: row.id, status: { in: DECISION_FROM[decision] } },
      data: { status: to, decidedAt: now, decidedBy: viewerId, updatedAt: now },
    });
    if (count === 0) {
      const current = await this.prisma.documentAccessRequest.findUniqueOrThrow({ where: { id: row.id } });
      // Pressing the same button twice is not an error.
      if (current.status === to) return { request: toRequestView(current) };
      throw new ConflictException(DOCUMENT_ACCESS_ERRORS.ALREADY_DECIDED);
    }

    await this.audit?.logAction({
      actorId: viewerId,
      actorType: 'user',
      action: DECISION_AUDIT[decision],
      entityType: 'document_access_request',
      entityId: row.id,
      sessionId,
      oldValue: { status: row.status },
      newValue: { status: to },
    });
    await this.notify({
      userId: row.requesterId,
      type: NotificationType.DOCUMENT_ACCESS_DECIDED,
      title: DECISION_TITLE[decision],
      body: row.post.title ?? undefined,
      actorId: viewerId,
      entityType: 'post',
      entityId: row.post.id,
      eventKey: ['doc_access_decided', row.id, to, now.toISOString()],
    });

    const fresh = await this.prisma.documentAccessRequest.findUniqueOrThrow({ where: { id: row.id } });
    return { request: toRequestView(fresh) };
  }

  // --------------------------------------------------------------- helpers

  /** A clean-or-not attachment on a post this viewer may read (feed rule, incl. institution-only); 404 otherwise. */
  private async findPublishedAttachment(postId: string, attachmentId: string, viewerId: string): Promise<PublishedAttachment> {
    const row = await this.prisma.postAttachment.findFirst({
      where: { id: attachmentId, postId },
      select: {
        id: true,
        postId: true,
        fileName: true,
        contentType: true,
        access: true,
        post: { select: { id: true, postType: true, accountType: true, accountId: true, title: true, status: true, deletedAt: true, details: true, audience: true } },
      },
    });
    if (!row || !canViewPublished(await viewerScope(this.prisma, viewerId), row.post)) {
      throw new NotFoundException(ATTACHMENT_ERRORS.NOT_FOUND);
    }
    const { status: _s, deletedAt: _d, audience: _a, ...post } = row.post;
    return { ...row, post };
  }

  private async blockedEitherWay(a: string, b: string): Promise<boolean> {
    const row = await this.prisma.userConnection.findFirst({
      where: {
        status: 'blocked',
        OR: [
          { requesterId: a, addresseeId: b },
          { requesterId: b, addresseeId: a },
        ],
      },
      select: { id: true },
    });
    return row !== null;
  }

  /** The people who decide: the individual, or up to OWNER_NOTIFY_MAX page admins. */
  private async ownerRecipients(post: PublishedAttachment['post']): Promise<string[]> {
    if (post.accountType === 'individual') return [post.accountId];
    if (post.accountType === 'organization') {
      const rows = await this.prisma.orgMember.findMany({
        where: { orgId: post.accountId, role: 'admin', status: 'active' },
        select: { userId: true },
        take: OWNER_NOTIFY_MAX,
      });
      return rows.map((r) => r.userId);
    }
    if (post.accountType === 'institution') {
      const rows = await this.prisma.institutionMember.findMany({
        where: { institutionId: post.accountId, role: 'admin', status: 'active' },
        select: { userId: true },
        take: OWNER_NOTIFY_MAX,
      });
      return rows.map((r) => r.userId);
    }
    return [];
  }

  private async notifyOwners(file: PublishedAttachment, requesterId: string, requestId: string, cycle: Date) {
    let recipients: string[];
    try {
      recipients = await this.ownerRecipients(file.post);
    } catch (error) {
      this.logger.warn(`notification.doc_access.failed request=${requestId} reason=${(error as Error).message.slice(0, 80)}`);
      return;
    }
    for (const userId of recipients) {
      if (userId === requesterId) continue;
      await this.notify({
        userId,
        type: NotificationType.DOCUMENT_ACCESS_REQUEST,
        title: 'Someone asked for one of your files',
        body: file.fileName,
        actorId: requesterId,
        entityType: 'post',
        entityId: file.post.id,
        // One notification per request cycle: a re-request after a decline notifies again.
        eventKey: ['doc_access_request', requestId, cycle.toISOString(), userId],
      });
    }
  }

  private async notify(input: {
    userId: string;
    type: string;
    title: string;
    body?: string;
    actorId: string;
    entityType: string;
    entityId: string;
    eventKey: string[];
  }) {
    if (!this.notifications) return;
    const { eventKey, ...rest } = input;
    try {
      await this.notifications.write({ ...rest, eventId: this.notifications.eventIdFor(...eventKey) });
    } catch (error) {
      // The request or decision is saved; a notification problem must not fail it.
      this.logger.warn(`notification.doc_access.failed type=${input.type} reason=${(error as Error).message.slice(0, 80)}`);
    }
  }

  private async logDownload(viewerId: string, attachmentId: string, grant: string, watermarked: boolean, sessionId?: string) {
    await this.audit?.logAction({
      actorId: viewerId,
      actorType: 'user',
      action: 'document_download',
      entityType: 'post_attachment',
      entityId: attachmentId,
      sessionId,
      newValue: { grant, watermarked },
    });
  }
}

function toRequestView(row: {
  id: string;
  status: string;
  createdAt: Date;
  decidedAt: Date | null;
}): AccessRequestView {
  const status = row.status as AccessRequestStatus;
  const again =
    (status === 'rejected' || status === 'revoked') && row.decidedAt
      ? new Date(row.decidedAt.getTime() + REREQUEST_COOLDOWN_MS)
      : null;
  return {
    id: row.id,
    status,
    createdAt: row.createdAt,
    decidedAt: row.decidedAt,
    canRequestAgainAt: again,
  };
}
