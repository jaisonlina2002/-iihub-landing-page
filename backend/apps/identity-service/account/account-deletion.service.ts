import { ConflictException, Inject, Injectable, Logger, NotFoundException, BadRequestException, Optional } from '@nestjs/common';
import type Redis from 'ioredis';

import { AuditService } from '../../../libs/audit/audit.service';
import { MEDIA_STORE } from '../../media-service/media-store/media-assets.service';
import type { MediaStore } from '../../media-service/media-store/media-store';
import { resumePath } from '../../profile-service/profile/resume/resume-files';
import { Prisma } from '../../../libs/database/generated/prisma/client';
import { SessionService } from '../auth/session/session.service';
import { TrustedDeviceService } from '../auth/session/trusted-device.service';
import { NotificationStore } from '../../notification-service/notifications/notification.store';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { AccountService, type RequestContext } from './account.service';
import type { DeleteAccountDto } from './dto/account.dto';
import { EventOutboxService } from '../../../libs/events/event-outbox.service';
import { SUBJECT_USER_DELETION, SUBJECT_POST_DELETE } from '../../../libs/contracts/events';

/**
 * A person erasing their own account (DPDP Act s.12, the right to erasure).
 *
 * What goes: the profile, education, work history, resume, posts' content and
 * files, reviews, likes, reshares, connections, follows, alerts, preferences,
 * notifications about or from them, and every sign-in session.
 *
 * What stays, because the law or the books need it: the credit ledger (a
 * financial record) and the audit log (append-only, and what proves the erasure
 * happened). Both point at the account row, so that row is kept but emptied:
 * no name, email, phone, handle, photo, date of birth or password remains, and
 * it can never sign in again.
 *
 * Posts are kept as emptied, removed rows titled "[deleted]" (the ledger points at them); their
 * files are no longer referenced, so the orphan sweep removes them from storage.
 */
@Injectable()
export class AccountDeletionService {
  private readonly logger = new Logger(AccountDeletionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly account: AccountService,
    private readonly sessions: SessionService,
    private readonly trustedDevices: TrustedDeviceService,
    private readonly audit: AuditService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    private readonly notifications: NotificationStore,
    // Their resume file in the media store, removed once the erasure commits.
    @Optional() @Inject(MEDIA_STORE) private readonly store?: MediaStore,
    @Optional() private readonly events?: EventOutboxService,
  ) {}

  async deleteAccount(userId: string, dto: DeleteAccountDto, ctx: RequestContext) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { accountType: true, accountState: true, passwordHash: true },
    });
    if (!user || user.accountState === 'deleted') throw new NotFoundException('Account not found');
    if (user.accountType !== 'individual') {
      throw new ConflictException('Organisation accounts are removed through support. Please contact us.');
    }
    if (user.passwordHash) {
      if (!dto.password) throw new BadRequestException('Enter your password to confirm.');
      await this.account.assertCurrentPassword(userId, user.passwordHash, dto.password);
    }

    const now = new Date();
    const resumeFile = await this.prisma.userResume.findUnique({ where: { userId }, select: { storageRef: true } });
    await this.prisma.$transaction(
      async (tx) => {
        // One erasure at a time for this person.
        await tx.$queryRaw`SELECT user_id FROM users WHERE user_id = ${userId}::uuid FOR UPDATE`;

        await tx.postAttachment.deleteMany({ where: { OR: [{ uploadedBy: userId }, { post: { authorId: userId } }] } });
        const authoredPosts = await tx.post.findMany({ where: { authorId: userId }, select: { id: true } });
        await tx.post.updateMany({
          where: { authorId: userId },
          // A published post must keep a title (a database rule), so it gets a neutral
          // one; the words, details and files are gone and the post is marked removed.
          data: { deletedAt: now, title: '[deleted]', body: null, details: {} },
        });
        for (const post of authoredPosts) {
          await this.events?.add({ subject: SUBJECT_POST_DELETE, payload: { postId: post.id } }, tx);
        }
        // Their requests for other people's files (requests for their own files
        // go with the attachments above, by foreign key).
        await tx.documentAccessRequest.deleteMany({ where: { requesterId: userId } });
        // Job and internship applications: the ones they sent, and the ones sent
        // to their openings (those posts are tombstoned above). The users row is
        // tombstoned too, never deleted, so the foreign key cascade never fires.
        await tx.postApplication.deleteMany({
          where: { OR: [{ applicantId: userId }, { post: { authorId: userId } }] },
        });
        // Hard delete: replies under their comments go too (parent_id ON DELETE CASCADE).
        await tx.postComment.deleteMany({ where: { authorId: userId } });
        await tx.postLike.deleteMany({ where: { userId } });
        await tx.postReshare.deleteMany({ where: { userId } });
        // Durable fan-out / matching jobs for their posts (posts are tombstoned
        // below, not deleted, so the posts FK cascade does not reach these).
        await tx.orgFanoutJob.deleteMany({ where: { OR: [{ authorId: userId }, { post: { authorId: userId } }] } });
        await tx.alertMatchJob.deleteMany({ where: { post: { authorId: userId } } });

        // Notifications live in MongoDB and are erased right after this transaction commits.
        // Messaging (spec D4, §8): the leaver's sent messages are deleted and
        // their side of every thread goes; the other person keeps the thread,
        // shown as "Deleted account". Threads nobody is left in are deleted.
        // Reports keep their snapshot for the retention period, without the
        // leaver's id. Their messaging choices go.
        await tx.message.deleteMany({ where: { senderId: userId } });
        await tx.conversationParticipant.deleteMany({ where: { userId } });
        await tx.$executeRaw`
          DELETE FROM conversations c
           WHERE (c.user_low_id = ${userId}::uuid OR c.user_high_id = ${userId}::uuid)
             AND NOT EXISTS (SELECT 1 FROM conversation_participants p WHERE p.conversation_id = c.id)`;
        await tx.messageReport.updateMany({ where: { reporterId: userId }, data: { reporterId: null } });
        await tx.messageReport.updateMany({ where: { reportedUserId: userId }, data: { reportedUserId: null } });
        await tx.messagingSettings.deleteMany({ where: { userId } });
        await tx.userConnection.deleteMany({ where: { OR: [{ requesterId: userId }, { addresseeId: userId }] } });
        await tx.orgFollow.deleteMany({ where: { userId } });
        await tx.notificationRule.deleteMany({ where: { userId } }); // their lookup rows go with them
        await tx.notificationPreference.deleteMany({ where: { userId } });
        await tx.emailOutbox.deleteMany({ where: { userId } }); // queued and sent emails quote their notifications
        // The devices they signed in from (M2-6-12A). The users row is
        // tombstoned below, not deleted, so the foreign key cascade never
        // fires for this table - the rows are removed here.
        await tx.userDevice.deleteMany({ where: { userId } });

        // People-tab links and admin removals about this person (they quote where they work or study).
        await tx.orgAffiliation.deleteMany({ where: { userId } });
        await tx.affiliationRemoval.deleteMany({ where: { userId } });
        // Consented institution associations, open and closed (history goes too).
        await tx.institutionAssociation.deleteMany({ where: { userId } });
        await tx.userEducation.deleteMany({ where: { userId } });
        await tx.userEmployment.deleteMany({ where: { userId } });
        await tx.userResume.deleteMany({ where: { userId } });
        // Their uploaded images (photo, cover, logos, post images): the rows
        // are released here and the media worker removes the stored files.
        await tx.mediaAsset.updateMany({
          where: { ownerUserId: userId },
          data: { ownerUserId: null, status: 'deleted', deletedAt: now },
        });
        await tx.institutionMember.deleteMany({ where: { userId } });
        await tx.orgMember.deleteMany({ where: { userId } });

        await tx.user.update({
          where: { id: userId },
          data: {
            fullName: 'Deleted user',
            firstName: 'Deleted',
            lastName: null,
            email: `deleted-${userId}@deleted.invalid`,
            authProvider: 'email',
            passwordHash: null,
            oauthSub: null,
            phone: null,
            username: `deleted${userId.replace(/-/g, '').slice(0, 12)}`,
            avatarUrl: null,
            coverUrl: null,
            bio: null,
            location: null,
            skills: [],
            interests: [],
            portfolioUrl: null,
            socialLinks: Prisma.DbNull,
            languages: [],
            certifications: [],
            accountRole: [],
            dateOfBirth: null,
            visibility: 'private',
            visibilityAudience: [],
            visibilityPeople: [],
            verificationBadge: false,
            verifiedDomain: null,
            verifiedEmailId: null,
            domainVerifiedAt: null,
            emailVerified: false,
            phoneVerified: false,
            allowAlertMatching: false,
            accountState: 'deleted',
            deletedAt: now,
          },
        });
        // Every email address of the person goes, the placeholder primary row too.
        await tx.userEmail.deleteMany({ where: { userId } });
        await this.events?.add({ subject: SUBJECT_USER_DELETION, payload: { userId } }, tx);

        // The log says it happened and when; it holds no name, email or other detail.
        await this.audit.logAction(
          {
            actorId: userId,
            actorType: 'user',
            action: 'account_delete',
            entityType: 'user',
            entityId: userId,
            sessionId: ctx.sessionId,
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
          },
          tx,
        );
      },
      { timeout: 60_000 },
    );

    // After the commit: the resume file itself (the row went with the erasure).
    // Deliberately NOT paused by the backup boundary (libs/storage/quarantine.ts):
    // erasure is never delayed by a backup (DPDP). A backup running at that
    // moment may then hold the row without its file; the restore drill reports
    // such rows, and restoring a deleted account is not done anyway.
    if (this.store && resumeFile?.storageRef) {
      await this.store.remove(resumePath(resumeFile.storageRef)).catch((error: unknown) =>
        new Logger(AccountDeletionService.name).error(
          `account.delete.resume_file_left ${error instanceof Error ? error.message : 'unknown'}`,
        ),
      );
    }

    // After the commit: their notifications (MongoDB) - the ones they received and
    // the ones that quote them for others. Tried twice; if MongoDB is down both times
    // the failure is logged loudly for follow-up, and the 60-day expiry removes them
    // in any case.
    for (let attempt = 1; ; attempt += 1) {
      try {
        await this.notifications.deleteForPerson(userId);
        break;
      } catch (error) {
        if (attempt >= 2) {
          this.logger.error(`account.delete.notifications.failed user=${userId} ${error instanceof Error ? error.message : 'unknown'}`);
          break;
        }
      }
    }

    // After the commit: no session or remembered device can come back, and the cached counters go.
    await this.sessions.revokeAll(userId);
    await this.trustedDevices.revokeAll(userId);
    await this.redis.del(`notif:${userId}:count`, `notif:${userId}:latest`).catch((error: unknown) =>
      this.logger.warn(`account.delete.cache ${error instanceof Error ? error.message : 'unknown'}`),
    );
    return { deleted: true };
  }
}
