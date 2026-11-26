import { MEDIA_STORE } from '../../media-service/media-store/media-assets.service';
import type { MediaStore } from '../../media-service/media-store/media-store';
import { readResumeContent } from '../../profile-service/profile/resume/resume-files';
import { RESUME_MESSAGES } from '../../profile-service/profile/resume/resume-text';
import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  UnprocessableEntityException,
} from '@nestjs/common';

import { AuditService } from '../../../libs/audit/audit.service';
import { FORBIDDEN_MESSAGE } from '../../identity-service/auth/rbac/rbac.constants';
import { NotificationsService } from '../../notification-service/notifications/notifications.service';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { canViewAudience, viewerScope } from '../../feed-service/posts/post-visibility';
import {
  ADMIN_SETTABLE,
  APPLICATIONS_MESSAGES,
  LIST_MAX,
  type ApplicationStatus,
} from './applications.constants';
import type { SetApplicationStatusDto, CreateApplicationDto } from './dto/applications.dto';

/** The account whose own posts the caller can review: an entity they administer, or their own individual posts. */
interface EntityAccount {
  kind: 'organization' | 'institution' | 'individual';
  accountType: 'organization' | 'institution' | 'individual';
  accountId: string;
}

/** One readable line for an application list, without shipping a whole post body. */
const shortSummary = (body: string | null | undefined): string | null => {
  const text = (body ?? '').replace(/\s+/g, ' ').trim();
  return text ? text.slice(0, 240) : null;
};

const POST_SELECT = {
  id: true,
  title: true,
  postType: true,
  accountType: true,
  accountId: true,
  details: true,
  audience: true,
} as const;

/**
 * In-app applications: an individual applies to a post published by an
 * organisation or institution account. Free of charge, one per person per
 * post. The receiving admin reads the applicant's live profile resume (here
 * the bytes are never copied), moves the application between submitted,
 * shortlisted and rejected, and keeps it after withdrawal hidden.
 */
@Injectable()
export class ApplicationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    @Optional() @Inject(MEDIA_STORE) private readonly store?: MediaStore,
  ) {}

  /* ------------------------------------------------------------ utilities */

  private async entityAccount(userId: string): Promise<EntityAccount> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { accountType: true, accountState: true },
    });
    if (!user || user.accountState !== 'active') {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }

    if (user.accountType === 'organization') {
      const membership = await this.prisma.orgMember.findFirst({
        where: { userId, status: 'active', role: 'admin' },
        select: { org: { select: { id: true, deletedAt: true } } },
      });
      if (!membership || membership.org.deletedAt) {
        throw new ForbiddenException(FORBIDDEN_MESSAGE);
      }
      return { kind: 'organization', accountType: 'organization', accountId: membership.org.id };
    }

    if (user.accountType === 'institution') {
      const membership = await this.prisma.institutionMember.findFirst({
        where: { userId, status: 'active', role: 'admin' },
        select: { institution: { select: { institutionId: true, deletedAt: true } } },
      });
      if (!membership || membership.institution.deletedAt) {
        throw new ForbiddenException(FORBIDDEN_MESSAGE);
      }
      return {
        kind: 'institution',
        accountType: 'institution',
        accountId: membership.institution.institutionId,
      };
    }

    // An individual owns their own posts: applications to those openings are
    // theirs to review, in the same list an entity admin sees.
    if (user.accountType === 'individual') {
      return { kind: 'individual', accountType: 'individual', accountId: userId };
    }

    throw new ForbiddenException(FORBIDDEN_MESSAGE);
  }

  private assertIndividual(accountType: string | null | undefined): void {
    if (accountType !== 'individual') throw new ForbiddenException(FORBIDDEN_MESSAGE);
  }

  /** A published entity post the applicant may read (institution-only posts included only for its people). */
  private async findApplicablePost(postId: string, userId: string) {
    const post = await this.prisma.post.findFirst({
      where: { id: postId, status: 'published', deletedAt: null },
      select: POST_SELECT,
    });
    if (!post || !canViewAudience(await viewerScope(this.prisma, userId), post)) {
      throw new NotFoundException(APPLICATIONS_MESSAGES.NOT_FOUND);
    }
    if (post.accountType !== 'organization' && post.accountType !== 'institution') {
      throw new ForbiddenException(APPLICATIONS_MESSAGES.NOT_ENTITY_POST);
    }
    return post;
  }

  /** The applyBy date string from details, strictly YYYY-MM-DD; anything else is ignored. */
  private applyByOf(post: { details: unknown }): string | null {
    const details = post.details as Record<string, unknown> | null;
    const raw = details?.applyBy;
    return typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null;
  }

  private today(): string {
    return new Date().toISOString().slice(0, 10);
  }

  /* --------------------------------------------------------------- state */

  /**
   * What one individual can do with this post. One endpoint so the screen
   * keeps no rules of its own.
   */
  async state(userId: string, accountType: string | undefined, postId: string) {
    this.assertIndividual(accountType);

    const found = await this.prisma.post.findFirst({
      where: { id: postId, status: 'published', deletedAt: null },
      select: POST_SELECT,
    });
    // A post this person may not read answers as if it were not there.
    const post = found && canViewAudience(await viewerScope(this.prisma, userId), found) ? found : null;
    const isEntityPost = !!post && (post.accountType === 'organization' || post.accountType === 'institution');

    const [existing, resume] = await Promise.all([
      post
        ? this.prisma.postApplication.findUnique({
            where: { postId_applicantId: { postId, applicantId: userId } },
            select: { status: true },
          })
        : null,
      this.prisma.userResume.findUnique({ where: { userId }, select: { userId: true } }),
    ]);

    const applyBy = post ? this.applyByOf(post) : null;
    const closed = applyBy !== null && this.today() > applyBy;

    return {
      applicable: isEntityPost,
      applied: !!existing,
      status: existing?.status ?? null,
      closed,
      hasResume: !!resume,
    };
  }

  /* --------------------------------------------------------------- create */

  async create(userId: string, dto: CreateApplicationDto): Promise<{ status: ApplicationStatus }> {
    const post = await this.findApplicablePost(dto.postId, userId);

    // Applications close at applyBy, that day inclusive.
    const applyBy = this.applyByOf(post);
    if (applyBy !== null && this.today() > applyBy) {
      throw new UnprocessableEntityException(APPLICATIONS_MESSAGES.CLOSED);
    }

    const resume = await this.prisma.userResume.findUnique({
      where: { userId },
      select: { userId: true },
    });
    if (!resume) throw new UnprocessableEntityException(APPLICATIONS_MESSAGES.NO_RESUME);

    let created: { id: string };
    try {
      created = await this.prisma.postApplication.create({
        data: { postId: post.id, applicantId: userId, note: dto.note ?? null, status: 'submitted' },
        select: { id: true },
      });
    } catch (error) {
      if (this.isUniqueViolation(error)) {
        throw new ConflictException(APPLICATIONS_MESSAGES.ALREADY_APPLIED);
      }
      throw error;
    }

    await this.audit.logAction({
      actorId: userId,
      actorType: 'user',
      action: 'application_create',
      entityType: 'post_application',
      entityId: created.id,
      newValue: { postId: post.id, postType: post.postType, ownerKind: post.accountType },
    });

    return { status: 'submitted' };
  }

  /* ----------------------------------------------------------------- sent */

  /** The applicant's own applications, newest first. */
  async sent(userId: string) {
    const rows = await this.prisma.postApplication.findMany({
      where: { applicantId: userId },
      orderBy: { createdAt: 'desc' },
      take: LIST_MAX,
      select: {
        id: true,
        postId: true,
        note: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        post: {
          select: {
            id: true,
            title: true,
            body: true,
            postType: true,
            accountType: true,
            accountId: true,
          },
        },
      },
    });

    const names = await this.ownerNames(
      rows.map((row) => (row.post.accountType === 'organization' ? row.post.accountId : null)).filter((v): v is string => v !== null),
      rows.map((row) => (row.post.accountType === 'institution' ? row.post.accountId : null)).filter((v): v is string => v !== null),
    );

    return {
      applications: rows.map((row) => ({
        id: row.id,
        postId: row.postId,
        title: row.post.title,
        summary: shortSummary(row.post.body),
        postType: row.post.postType,
        ownerKind: row.post.accountType,
        ownerName: names.get(row.post.accountId) ?? null,
        note: row.note,
        status: row.status,
        appliedAt: row.createdAt,
        updatedAt: row.updatedAt,
      })),
    };
  }

  /** The receiving org/institution's applications, newest first; withdrawn ones are hidden. */
  async received(userId: string) {
    const account = await this.entityAccount(userId);

    const rows = await this.prisma.postApplication.findMany({
      where: {
        status: { not: 'withdrawn' },
        post:
          account.kind === 'individual'
            ? { authorId: account.accountId, deletedAt: null }
            : { accountType: account.kind, accountId: account.accountId },
      },
      orderBy: { createdAt: 'desc' },
      take: LIST_MAX,
      select: {
        id: true,
        note: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        applicantId: true,
        post: {
          select: { id: true, title: true, body: true, postType: true },
        },
        applicant: { select: { fullName: true, username: true, avatarUrl: true, bio: true } },
      },
    });

    const applicantIds = [...new Set(rows.map((row) => row.applicantId))];
    const resumes = applicantIds.length
      ? await this.prisma.userResume.findMany({
          where: { userId: { in: applicantIds } },
          select: { userId: true },
        })
      : [];
    const resumeSet = new Set(resumes.map((row) => row.userId));

    return {
      applications: rows.map((row) => ({
        id: row.id,
        postId: row.post.id,
        postTitle: row.post.title,
        postSummary: shortSummary(row.post.body),
        postType: row.post.postType,
        applicantName: row.applicant.fullName,
        applicantUsername: row.applicant.username,
        applicantAvatarUrl: row.applicant.avatarUrl,
        applicantSummary: shortSummary(row.applicant.bio),
        note: row.note,
        status: row.status,
        appliedAt: row.createdAt,
        updatedAt: row.updatedAt,
        hasResume: resumeSet.has(row.applicantId),
      })),
    };
  }

  /* ------------------------------------------------------------- status */

  async setStatus(
    userId: string,
    applicationId: string,
    dto: SetApplicationStatusDto,
  ): Promise<{ id: string; status: string }> {
    const account = await this.entityAccount(userId);
    if (!ADMIN_SETTABLE.includes(dto.status as ApplicationStatus)) {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }

    const row = await this.prisma.postApplication.findFirst({
      where: {
        id: applicationId,
        post:
          account.kind === 'individual'
            ? { authorId: account.accountId, deletedAt: null }
            : { accountType: account.kind, accountId: account.accountId },
      },
      select: { id: true, status: true, applicantId: true, postId: true },
    });
    if (!row) throw new NotFoundException(APPLICATIONS_MESSAGES.NOT_FOUND);
    if (row.status === 'withdrawn') {
      throw new ConflictException(APPLICATIONS_MESSAGES.WITHDRAWN);
    }

    const updated = await this.prisma.postApplication.update({
      where: { id: row.id },
      data: { status: dto.status },
      select: { id: true, status: true },
    });

    await this.audit.logAction({
      actorId: userId,
      actorType: 'user',
      action: 'application_status',
      entityType: 'post_application',
      entityId: row.id,
      oldValue: { status: row.status },
      newValue: { status: updated.status },
    });

    // Notify the applicant of the decision. One event per application and
    // outcome, so a replayed decision cannot double-notify; a failure here
    // never undoes the status change that was already audited above.
    if (dto.status === 'shortlisted' || dto.status === 'rejected') {
      try {
        const type = dto.status === 'shortlisted' ? 'application_shortlisted' : 'application_rejected';
        await this.notifications.write({
          userId: row.applicantId,
          type,
          title: dto.status === 'shortlisted' ? 'Your application was shortlisted' : 'Your application was not accepted',
          actorId: userId,
          entityType: 'application',
          entityId: row.id,
          eventId: this.notifications.eventIdFor('application', row.id, dto.status),
          data: { postId: row.postId },
        });
      } catch {
        // The decision is saved and audited; the heads-up is best effort.
      }
    }

    return updated;
  }

  /** The applicant withdraws their own application, while it can be. */
  async withdraw(userId: string, applicationId: string): Promise<{ id: string; status: string }> {
    const row = await this.prisma.postApplication.findFirst({
      where: { id: applicationId, applicantId: userId },
      select: { id: true, status: true },
    });
    if (!row) throw new NotFoundException(APPLICATIONS_MESSAGES.NOT_FOUND);
    if (row.status === 'rejected') {
      throw new ConflictException(APPLICATIONS_MESSAGES.WITH_DECISION);
    }
    if (row.status === 'withdrawn') {
      throw new ConflictException(APPLICATIONS_MESSAGES.WITHDRAWN);
    }

    const updated = await this.prisma.postApplication.update({
      where: { id: row.id },
      data: { status: 'withdrawn' },
      select: { id: true, status: true },
    });

    await this.audit.logAction({
      actorId: userId,
      actorType: 'user',
      action: 'application_withdraw',
      entityType: 'post_application',
      entityId: row.id,
      oldValue: { status: row.status },
    });

    return updated;
  }

  /* ------------------------------------------------------------- resume */

  /** The receiving admin reads the applicant's live profile resume. */
  async resumeFor(userId: string, applicationId: string) {
    const account = await this.entityAccount(userId);

    const row = await this.prisma.postApplication.findFirst({
      where: {
        id: applicationId,
        status: { not: 'withdrawn' },
        post:
          account.kind === 'individual'
            ? { authorId: account.accountId, deletedAt: null }
            : { accountType: account.kind, accountId: account.accountId },
      },
      select: { id: true, applicantId: true },
    });
    if (!row) throw new NotFoundException(APPLICATIONS_MESSAGES.NOT_FOUND);

    const resume = await this.prisma.userResume.findUnique({
      where: { userId: row.applicantId },
    });
    if (!resume) throw new NotFoundException(APPLICATIONS_MESSAGES.RESUME_GONE);
    // The same rule as the owner's own download: a file no malware scanner has
    // cleared is never served - to an organisation least of all.
    if (resume.scanStatus !== 'clean') throw new ConflictException(RESUME_MESSAGES.PENDING_SCAN);

    const content = await readResumeContent(this.store, resume);
    // Someone else's resume leaving the platform: who, whose, through which
    // application (media gap audit H2). Written only once the file is in hand.
    await this.audit.logAction({
      actorId: userId,
      actorType: 'user',
      action: 'resume_download',
      entityType: 'user',
      entityId: row.applicantId,
      newValue: { applicationId: row.id },
    });
    return {
      fileName: resume.fileName,
      contentType: resume.contentType,
      sizeBytes: resume.sizeBytes,
      uploadedAt: resume.uploadedAt,
      content,
    };
  }

  /* ------------------------------------------------------------- private */

  private isUniqueViolation(error: unknown): boolean {
    const err = error as { code?: string };
    return err?.code === 'P2002';
  }

  private async ownerNames(orgIds: string[], instIds: string[]): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    if (orgIds.length) {
      const rows = await this.prisma.organization.findMany({
        where: { id: { in: orgIds } },
        select: { id: true, legalName: true },
      });
      for (const row of rows) map.set(row.id, row.legalName);
    }
    if (instIds.length) {
      const rows = await this.prisma.institution.findMany({
        where: { institutionId: { in: instIds } },
        select: { institutionId: true, name: true },
      });
      for (const row of rows) map.set(row.institutionId, row.name);
    }
    return map;
  }
}
