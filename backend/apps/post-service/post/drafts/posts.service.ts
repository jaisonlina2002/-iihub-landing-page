import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { Post } from '../../../../libs/database/generated/prisma/client';

import { RbacService } from '../../../identity-service/auth/rbac/rbac.service';
import { PrismaService } from '../../../../libs/database/postgres/prisma.service';
import { PostAccessService, POST_NOT_FOUND } from '../attachments/post-access.service';
import { postTypeAllowedFor, publishRequiredFields } from '../post-types';
import {
  hasIpConsent,
  dropHubLinks,
  HUB_POST_TYPES,
  IP_CONSENT_KEY,
  IP_CONSENT_VERSION,
  isAccessPolicyValid,
  isIpProtectionValid,
  isLifecycleStatusValid,
  isNdaGated,
  isProjectStageValid,
  LIFECYCLE_STATUSES,
  PROJECT_STAGES_BY_TYPE,
} from '../../../feed-service/posts/post-visibility';
import {
  PERSON_KEYS,
  SINGLE_PERSON_KEYS,
  sanitisePeople,
  PersonFieldsError,
} from '../../../feed-service/posts/team-members';
import type { CreateDraftDto, UpdateDraftDto } from './dto/draft.dto';
import { AlertMatcherService } from '../../../notification-service/alerts/alert-matcher.service';
import { OrgPostFanoutService } from '../../../relationship-service/relationships/org-post-fanout.service';
import { InstitutionPostFanoutService } from '../../../organization-service/associations/institution-post-fanout.service';
import { NotificationsService } from '../../../notification-service/notifications/notifications.service';
import { EventOutboxService } from '../../../../libs/events/event-outbox.service';
import { SUBJECT_POST_DRAFT, SUBJECT_POST_PUBLISHED, SUBJECT_POST_DELETE } from '../../../../libs/contracts/events';
import { AuditService } from '../../../../libs/audit/audit.service';

export const POST_ERRORS = {
  NO_ACCOUNT: 'This account cannot create posts.',
  STALE: 'This draft was changed somewhere else. Reload it and try again.',
  PUBLISHED_LOCKED: 'A published post can no longer be edited as a draft.',
  DETAILS_TOO_LARGE: 'The post details are too large.',
  NO_CREDITS: 'No credits left to publish. Top up and try again.',
  IP_CONSENT_REQUIRED:
    'Confirm that you own or represent this invention and consent to publishing its details before you publish.',
} as const;

/** 422 for an NDA-gated post without the owner's publication consent (post-visibility.ts). */
function ipConsentMissing(): UnprocessableEntityException {
  return new UnprocessableEntityException({ message: POST_ERRORS.IP_CONSENT_REQUIRED, missing: [IP_CONSENT_KEY] });
}

/** 402 Payment Required: the standard "needs a credit" answer, with the balance. */
export class InsufficientCreditsException extends HttpException {
  constructor(balance: number) {
    super(
      {
        statusCode: 402,
        error: 'Payment Required',
        code: 'insufficient_credits',
        message: POST_ERRORS.NO_CREDITS,
        balance,
      },
      402,
    );
  }
}

const DETAILS_MAX_BYTES = 50_000;
const LIST_MAX = 50;

/** What the UI may see of a post: no storage keys, no author id. */
export interface PostView {
  id: string;
  accountType: string;
  postType: string;
  status: string;
  title: string | null;
  body: string | null;
  details: unknown;
  version: number;
  publishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  /** public, or institution (only the institution's members and associated people). */
  audience: string;
}

/** A published post with its engagement, for the "my posts" list. */
export interface PublishedPostView extends PostView {
  likes: number;
  comments: number;
  reshares: number;
}

export interface PublishResult {
  post: PostView;
  /** True only on the call that actually spent the credit. A repeat is false. */
  charged: boolean;
  /** True when this publish queued "Notify my students" (institutions only). */
  notifyingStudents?: boolean;
}

/** Only institutions may post these types (an announcement). */
export const TYPE_NOT_ALLOWED = 'Only institutions can post an announcement.';
/** "Notify my students" is for institutions. */
export const NOTIFY_NOT_ALLOWED = 'Only institutions can notify their students.';

interface PostingAccount {
  accountType: 'individual' | 'organization' | 'institution';
  accountId: string;
}

function toView(post: Post): PostView {
  return {
    id: post.id,
    accountType: post.accountType,
    postType: post.postType,
    status: post.status,
    title: post.title,
    body: post.body,
    details: post.details,
    version: post.version,
    publishedAt: post.publishedAt,
    createdAt: post.createdAt,
    updatedAt: post.updatedAt,
    audience: post.audience,
  };
}

/** Institution-only is an institution's choice; nobody else has an institution to limit a post to. */
export const AUDIENCE_NOT_ALLOWED = 'Only institutions can limit a post to their own members.';

/**
 * Drafts and publishing (M2-5-PST-05).
 *
 * - The posting account always comes from the session, never from a request.
 * - Saving or editing a draft never touches the ledger.
 * - Publish spends exactly one credit, in the same transaction as the status
 *   change. A failure rolls both back; a repeat finds the post already
 *   published and spends nothing.
 */
@Injectable()
export class PostsService {
  private readonly logger = new Logger(PostsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly rbac: RbacService,
    private readonly access: PostAccessService,
    @Optional() private readonly notifications?: NotificationsService,
    @Optional() private readonly alerts?: AlertMatcherService,
    @Optional() private readonly followFanout?: OrgPostFanoutService,
    @Optional() private readonly events?: EventOutboxService,
    @Optional() private readonly studentFanout?: InstitutionPostFanoutService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  async createDraft(userId: string, dto: CreateDraftDto): Promise<PostView> {
    const account = await this.resolveAccount(userId);
    if (!postTypeAllowedFor(dto.postType, account.accountType)) throw new ForbiddenException(TYPE_NOT_ALLOWED);
    if (dto.audience === 'institution' && account.accountType !== 'institution') {
      throw new BadRequestException(AUDIENCE_NOT_ALLOWED);
    }
    this.checkDetails(dto.details);
    await this.validateProjectFields(dto.postType, dto.details);
    await this.normalisePeople(dto.details);
    if (dto.details) dropHubLinks(dto.postType, dto.details);
    const post = await this.prisma.$transaction(async (tx) => {
      const created = await tx.post.create({
        data: {
          accountType: account.accountType,
          accountId: account.accountId,
          authorId: userId,
          postType: dto.postType,
          title: dto.title || null,
          body: dto.body || null,
          details: (dto.details ?? {}) as object,
          audience: dto.audience ?? 'public',
        },
      });
      await this.events?.add({ subject: SUBJECT_POST_DRAFT, payload: { postId: created.id } }, tx);
      return created;
    });
    return toView(post);
  }

  async updateDraft(userId: string, postId: string, dto: UpdateDraftDto): Promise<PostView> {
    await this.access.findManageablePost(userId, postId);
    this.checkDetails(dto.details);

    const current = await this.prisma.post.findFirst({ where: { id: postId, deletedAt: null } });
    if (!current) throw new NotFoundException(POST_NOT_FOUND);
    await this.validateProjectFields(dto.postType ?? current.postType, dto.details, postId);
    await this.normalisePeople(dto.details);
    if (dto.postType !== undefined && !postTypeAllowedFor(dto.postType, current.accountType)) {
      throw new ForbiddenException(TYPE_NOT_ALLOWED);
    }
    if (dto.audience === 'institution' && current.accountType !== 'institution') {
      throw new BadRequestException(AUDIENCE_NOT_ALLOWED);
    }

    const data: Record<string, unknown> = {};
    const audienceChange = dto.audience !== undefined && dto.audience !== current.audience;
    if (audienceChange) data.audience = dto.audience;
    if (dto.postType !== undefined) data.postType = dto.postType;
    if (dto.title !== undefined) data.title = dto.title || null;
    if (dto.body !== undefined) data.body = dto.body || null;
    if (dto.details !== undefined) data.details = { ...(current.details as Record<string, unknown>), ...dto.details };
    // A type without a Code & Document Hub keeps no hub links, also when an
    // edit turns a project into, say, an event.
    const nextType = dto.postType ?? current.postType;
    if (!HUB_POST_TYPES.has(nextType) && (dto.details !== undefined || dto.postType !== undefined)) {
      const merged = { ...((data.details ?? current.details ?? {}) as Record<string, unknown>) };
      if (dropHubLinks(nextType, merged)) data.details = merged;
    }

    // A live post keeps the bar it passed at publish: the edit may change the
    // words, but it cannot blank the title or body the feed shows.
    if (current.status === 'published') {
      const merged = { ...current, ...data } as Record<string, unknown>;
      const missing = publishRequiredFields(current.postType).filter(
        (field) => !String(merged[field] ?? '').trim(),
      );
      if (missing.length > 0) {
        throw new UnprocessableEntityException({
          message: 'This post is not complete enough to publish.',
          missing,
        });
      }
      if (isNdaGated(String(merged.postType), merged.details) && !hasIpConsent(merged.details)) throw ipConsentMissing();
    }
    // Consent given (or re-given) on a live gated post is recorded with the edit.
    const consentGiven =
      current.status === 'published' &&
      dto.details !== undefined &&
      isNdaGated(dto.postType ?? current.postType, dto.details) &&
      !hasIpConsent(current.details);

    // One statement decides: a post at the version the editor saw may change,
    // a draft and a live post alike. A second tab, or a retry after a publish,
    // matches no row. (The post_version trigger bumps the version.)
    // A visibility change is recorded with the edit, in one transaction.
    const saved = await this.prisma.$transaction(async (tx) => {
      const changed = await tx.post.updateMany({
        where: {
          id: postId,
          deletedAt: null,
          status: { in: ['draft', 'published'] },
          version: dto.expectedVersion,
        },
        data,
      });
      if (changed.count === 0) {
        throw new ConflictException(
          current.status === 'draft' || current.status === 'published'
            ? POST_ERRORS.STALE
            : POST_ERRORS.PUBLISHED_LOCKED,
        );
      }
      if (audienceChange) {
        await this.audit?.logAction(
          {
            actorId: userId,
            actorType: 'user',
            action: 'post_audience_change',
            entityType: 'post',
            entityId: postId,
            oldValue: { audience: current.audience },
            newValue: { audience: dto.audience },
          },
          tx,
        );
      }
      // Phase 1a: audit accessPolicy and lifecycleStatus changes.
      const newAccessPolicy = dto.details?.accessPolicy;
      const oldAccessPolicy = (current.details as Record<string, unknown> | null)?.accessPolicy;
      if (newAccessPolicy !== undefined && newAccessPolicy !== oldAccessPolicy) {
        await this.audit?.logAction(
          {
            actorId: userId,
            actorType: 'user',
            action: 'post_access_policy_change',
            entityType: 'post',
            entityId: postId,
            oldValue: { accessPolicy: oldAccessPolicy ?? null },
            newValue: { accessPolicy: newAccessPolicy },
          },
          tx,
        );
      }
      const newLifecycle = dto.details?.lifecycleStatus;
      const oldLifecycle = (current.details as Record<string, unknown> | null)?.lifecycleStatus;
      if (newLifecycle !== undefined && newLifecycle !== oldLifecycle) {
        await this.audit?.logAction(
          {
            actorId: userId,
            actorType: 'user',
            action: 'post_lifecycle_change',
            entityType: 'post',
            entityId: postId,
            oldValue: { lifecycleStatus: oldLifecycle ?? null },
            newValue: { lifecycleStatus: newLifecycle },
          },
          tx,
        );
      }
      if (consentGiven) await this.logIpConsent(userId, postId, tx);
      const row = await tx.post.findFirst({ where: { id: postId, deletedAt: null } });
      if (!row) throw new NotFoundException(POST_NOT_FOUND);
      await this.events?.add(
        { subject: row.status === 'published' ? SUBJECT_POST_PUBLISHED : SUBJECT_POST_DRAFT, payload: { postId } },
        tx,
      );
      return row;
    });
    return toView(saved);
  }

  async getPost(userId: string, postId: string): Promise<PostView> {
    await this.access.findManageablePost(userId, postId);
    const post = await this.prisma.post.findFirst({ where: { id: postId, deletedAt: null } });
    if (!post) throw new NotFoundException(POST_NOT_FOUND);
    return toView(post);
  }

  /**
   * Deletes one of the caller's posts - a draft or a published one - softly:
   * the row and its engagement stay for audit, the post leaves the feed, the
   * counts, the post detail and every list of the author's posts (all of them
   * ask for `deletedAt: null`). Only the author - or an admin of the
   * organisation or institution account behind the post - may delete it.
   */
  async deletePost(userId: string, postId: string): Promise<void> {
    await this.access.findDeletablePost(userId, postId);
    await this.prisma.$transaction(async (tx) => {
      await tx.post.update({ where: { id: postId }, data: { deletedAt: new Date() } });
      await this.events?.add({ subject: SUBJECT_POST_DELETE, payload: { postId } }, tx);
    });
  }

  /** The caller's own account's drafts, most recently edited first. */
  async listDrafts(
    userId: string,
    options: { limit?: number; offset?: number } = {},
  ): Promise<{ drafts: PostView[]; total: number }> {
    const account = await this.resolveAccount(userId);
    const where = {
      accountType: account.accountType,
      accountId: account.accountId,
      status: 'draft',
      deletedAt: null,
    };
    const [rows, total] = await Promise.all([
      this.prisma.post.findMany({
        where,
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        take: Math.min(Math.max(options.limit ?? 20, 1), LIST_MAX),
        skip: Math.max(options.offset ?? 0, 0),
      }),
      this.prisma.post.count({ where }),
    ]);
    return { drafts: rows.map(toView), total };
  }

  /**
   * The account's own published posts, newest first, with their likes,
   * comments (not deleted) and reshares. The sibling of listDrafts: the same
   * account rule (from the session only) and the same paging.
   */
  async listPublished(
    userId: string,
    options: { limit?: number; offset?: number; types?: readonly string[] } = {},
  ): Promise<{ posts: PublishedPostView[]; total: number }> {
    const account = await this.resolveAccount(userId);
    const where = {
      accountType: account.accountType,
      accountId: account.accountId,
      status: 'published',
      deletedAt: null,
      // Optional narrowing to some types (the institution dashboard's Projects); one account's rows only.
      ...(options.types && options.types.length > 0 ? { postType: { in: [...options.types] } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.post.findMany({
        where,
        orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
        take: Math.min(Math.max(options.limit ?? 20, 1), LIST_MAX),
        skip: Math.max(options.offset ?? 0, 0),
        include: {
          _count: {
            select: { likes: true, reshares: true, comments: { where: { deletedAt: null } } },
          },
        },
      }),
      this.prisma.post.count({ where }),
    ]);
    return {
      posts: rows.map(({ _count, ...post }) => ({
        ...toView(post),
        likes: _count.likes,
        comments: _count.comments,
        reshares: _count.reshares,
      })),
      total,
    };
  }

  async publish(
    userId: string,
    postId: string,
    options: { notifyStudents?: { types?: string[] } } = {},
  ): Promise<PublishResult> {
    const target = await this.access.findManageablePost(userId, postId);
    if (options.notifyStudents && target.accountType !== 'institution') {
      throw new BadRequestException(NOTIFY_NOT_ALLOWED);
    }

    const result = await this.prisma.$transaction(async (tx): Promise<PublishResult> => {
      // Lock the post row: two publishes of the same post run one after the
      // other, and the second sees the first one's result.
      await tx.$queryRaw`SELECT id FROM posts WHERE id = ${postId}::uuid FOR UPDATE`;
      const post = await tx.post.findFirst({ where: { id: postId, deletedAt: null } });
      if (!post) throw new NotFoundException(POST_NOT_FOUND);

      if (post.status === 'published') return { post: toView(post), charged: false };

      const missing = publishRequiredFields(post.postType).filter((field) => !post[field]?.trim());
      if (missing.length > 0) {
        throw new UnprocessableEntityException({
          message: 'This post is not complete enough to publish.',
          missing,
        });
      }
      await this.validateProjectFields(post.postType, post.details as Record<string, unknown> | undefined, postId);
      const gated = isNdaGated(post.postType, post.details);
      if (gated && !hasIpConsent(post.details)) throw ipConsentMissing();

      // Lock the account's balance: two different posts of one account cannot
      // both spend the last credit.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${target.accountType}:${target.accountId}`}))`;
      const rows = await tx.$queryRaw<{ balance: number }[]>`
        SELECT balance FROM credit_balances
        WHERE account_type = ${target.accountType} AND account_id = ${target.accountId}::uuid`;
      const balance = rows.length === 0 ? 0 : rows[0].balance;
      if (balance < 1) throw new InsufficientCreditsException(balance);

      await tx.post.update({
        where: { id: postId },
        data: { status: 'published', publishedAt: new Date() },
      });
      await tx.creditLedger.create({
        data: {
          accountType: target.accountType,
          accountId: target.accountId,
          amount: -1,
          reason: 'publish',
          postId,
          createdBy: userId,
        },
      });
      if (gated) await this.logIpConsent(userId, postId, tx);

      const published = await tx.post.findUniqueOrThrow({ where: { id: postId } });
      await this.events?.add({ subject: SUBJECT_POST_PUBLISHED, payload: { postId } }, tx);
      // Finding who wants this post is a job in the same transaction: it exists if and only if the
      // publish does, and a worker picks it up even if this process dies right after the commit.
      await tx.alertMatchJob.upsert({ where: { postId }, create: { postId }, update: {} });
      // Durable, chunked follower fan-out for org posts (B.1): enqueued in the same transaction.
      if (target.accountType === 'organization') {
        await tx.orgFanoutJob.upsert({
          where: { postId },
          create: { postId, orgId: target.accountId, authorId: userId },
          update: { orgId: target.accountId, authorId: userId },
        });
      }
      // "Notify my students": the confirmed associations of the institution
      // hear about it (a durable job, enqueued only with the publish itself).
      const notifyingStudents = target.accountType === 'institution' && Boolean(options.notifyStudents);
      if (notifyingStudents) {
        const types = options.notifyStudents?.types ?? [];
        await tx.institutionFanoutJob.upsert({
          where: { postId },
          create: { postId, institutionId: target.accountId, authorId: userId, types },
          update: {},
        });
      }
      return { post: toView(published), charged: true, notifyingStudents };
    });

    // After the commit, never inside it: a person is only told about a publish
    // that really happened, and a notification problem cannot undo one. The
    // event id is fixed by the post, so a replay cannot notify twice.
    if (result.charged) {
      this.notifyPublished(userId, postId, result.post.title);
      // People whose custom alerts match this post hear about it (fire and forget).
      this.alerts?.onPublished(postId);
      // Followers of an organisation hear when it publishes (fire and forget, durable job is the safety net).
      this.followFanout?.onPublished(postId);
      if (result.notifyingStudents) this.studentFanout?.onPublished(postId);
    }
    return result;
  }

  /** Best effort: the publish is already done and paid for, so a failure here is only logged. */
  private notifyPublished(userId: string, postId: string, title: string | null): void {
    const notifications = this.notifications;
    if (!notifications) return;
    void Promise.resolve()
      .then(() =>
        notifications.notifyWallet({
          userId,
          kind: 'spend',
          amount: -1,
          title: 'Credit charged to publish post',
          body: title ?? 'Post published',
          actorId: userId,
          entityType: 'post',
          entityId: postId,
          eventId: notifications.eventIdFor('wallet_change', 'publish', postId),
        }),
      )
      .catch((error: unknown) => {
        this.logger.warn(`notification.publish.failed post=${postId} reason=${(error as Error).message.slice(0, 80)}`);
      });
  }

  /**
   * The account a new post belongs to, from the session user alone. An
   * organisation or institution needs an active account and an active admin
   * membership; an individual posts as themselves.
   */
  private async resolveAccount(userId: string): Promise<PostingAccount> {
    const account = await this.rbac.loadAccount(userId);
    if (!account) throw new ForbiddenException(POST_ERRORS.NO_ACCOUNT);

    if (account.accountType === 'individual') {
      return { accountType: 'individual', accountId: userId };
    }
    if (account.accountState !== 'active') throw new ForbiddenException(POST_ERRORS.NO_ACCOUNT);
    if (account.accountType === 'organization') {
      const org = await this.rbac.findActiveOrgAdmin(userId);
      if (org) return { accountType: 'organization', accountId: org.orgId };
    }
    if (account.accountType === 'institution') {
      const institution = await this.rbac.findActiveInstitutionAdmin(userId);
      if (institution) return { accountType: 'institution', accountId: institution.institutionId };
    }
    throw new ForbiddenException(POST_ERRORS.NO_ACCOUNT);
  }

  /** The owner's consent to publish a gated post, with the wording version, in the audit log (server time). */
  private logIpConsent(userId: string, postId: string, tx: Parameters<AuditService['logAction']>[1]) {
    return this.audit?.logAction(
      {
        actorId: userId,
        actorType: 'user',
        action: 'ip_publication_consent',
        entityType: 'post',
        entityId: postId,
        newValue: { version: IP_CONSENT_VERSION },
      },
      tx,
    );
  }

  private checkDetails(details: Record<string, unknown> | undefined) {
    if (details && Buffer.byteLength(JSON.stringify(details)) > DETAILS_MAX_BYTES) {
      throw new UnprocessableEntityException(POST_ERRORS.DETAILS_TOO_LARGE);
    }
  }

  /**
   * People fields (team-members.ts): a submitted JSON list is cleaned, and each
   * platform member must be a live account. Their name and username are taken
   * from the account, never from the request. Older plain-text values pass
   * untouched. Rewrites each structured person field in place.
   */
  private async normalisePeople(details: Record<string, unknown> | undefined): Promise<void> {
    if (!details) return;
    const fields = PERSON_KEYS.flatMap((key) => {
      const raw = details[key];
      if (typeof raw !== 'string' || !raw.trim().startsWith('[')) return [];
      try {
        return [{
          key,
          list: sanitisePeople(raw, (SINGLE_PERSON_KEYS as readonly string[]).includes(key) ? 1 : undefined),
        }];
      } catch (error) {
        if (error instanceof PersonFieldsError) throw new BadRequestException(error.message);
        throw error;
      }
    });
    const ids = fields.flatMap(({ list }) => list.flatMap((member) => (member.userId ? [member.userId] : [])));
    if (ids.length > 0) {
      const accounts = await this.prisma.user.findMany({
        where: { id: { in: ids }, deletedAt: null, accountState: 'active' },
        select: { id: true, fullName: true, username: true },
      });
      const byId = new Map(accounts.map((account) => [account.id, account]));
      for (const { list } of fields) {
        for (const member of list) {
          if (!member.userId) continue;
          const account = byId.get(member.userId);
          if (!account) throw new BadRequestException('A person account was not found.');
          member.name = account.fullName;
          member.username = account.username;
        }
      }
    }
    for (const { key, list } of fields) {
      details[key] = list.length > 0 ? JSON.stringify(list) : '';
    }
  }

  /**
   * Phase 1a: validate the four new project fields when present, and the
   * public preview designation. Awaited by every caller: a refused preview
   * must reach the client as a 400, never as an unhandled rejection.
   */
  private async validateProjectFields(postType: string, details: Record<string, unknown> | undefined, postId?: string): Promise<void> {
    if (!details) return;
    if (details.lifecycleStatus !== undefined && !isLifecycleStatusValid(details.lifecycleStatus)) {
      throw new BadRequestException('lifecycleStatus must be one of: ' + LIFECYCLE_STATUSES.join(', '));
    }
    if (details.projectStage !== undefined && !isProjectStageValid(postType, details.projectStage)) {
      const allowed = PROJECT_STAGES_BY_TYPE[postType];
      throw new BadRequestException('projectStage must be one of: ' + (allowed ? allowed.join(', ') : '(none for this type)'));
    }
    if (details.ipProtection !== undefined && !isIpProtectionValid(details.ipProtection)) {
      throw new BadRequestException('ipProtection must be one of: NONE, COPYRIGHT, TRADE_SECRET, PATENT_PENDING, PATENTED, OPEN_SOURCE');
    }
    if (details.accessPolicy !== undefined && !isAccessPolicyValid(details.accessPolicy)) {
      throw new BadRequestException('accessPolicy must be one of: PUBLIC, NDA_REQUIRED');
    }
    // Public preview image: must be a clean image attachment belonging to this post.
    if (details.publicPreviewAttachmentId !== undefined && details.publicPreviewAttachmentId !== null && details.publicPreviewAttachmentId !== '') {
      if (typeof details.publicPreviewAttachmentId !== 'string' || !/^[0-9a-f-]{36}$/i.test(details.publicPreviewAttachmentId)) {
        throw new BadRequestException('publicPreviewAttachmentId must be a valid attachment id');
      }
      // A new post has no attachments yet, so nothing can be designated.
      if (!postId) throw new BadRequestException('Public preview attachment does not belong to this post');
      await this.validatePublicPreview(postId, details.publicPreviewAttachmentId as string);
    }
  }

  private async validatePublicPreview(postId: string, attachmentId: string): Promise<void> {
    const row = await this.prisma.postAttachment.findFirst({
      where: { id: attachmentId, postId },
      select: { contentType: true, scanStatus: true },
    });
    if (!row) throw new BadRequestException('Public preview attachment does not belong to this post');
    if (!/^image\/(png|jpe?g|webp)$/i.test(row.contentType)) throw new BadRequestException('Public preview must be an image');
    if (row.scanStatus !== 'clean') throw new BadRequestException('Public preview attachment must be scanned clean');
  }
}
