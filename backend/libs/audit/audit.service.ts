import { Injectable } from '@nestjs/common';
import { AuditLog, Prisma } from '../database/generated/prisma/client';
import { PrismaService } from '../database/postgres/prisma.service';

/**
 * Legal values for audit_log.action - the decisions an admin can take.
 *
 * The column is VARCHAR(100) to match the reference document
 * (IIHub_Database_Schema.xlsx 7.3.16.8). It is a plain string rather than a
 * Postgres enum to stay consistent with the rest of the schema
 * (account_state, account_role, ...). The union type below still gives
 * compile-time safety, so a typo cannot be written at runtime.
 */
export const ADMIN_ACTIONS = [
  'approve',
  'reject',
  'suspend',
  'role_change',
  'provider_config',
] as const;

export type AdminActionKind = (typeof ADMIN_ACTIONS)[number];

/**
 * Actions a user takes on their own account (actor_type 'user'):
 * registration (M2-3-09), successful sign-in/sign-out (M2-3-11), the rest
 * of the authentication events Master doc 9.4 asks for - otp_verify,
 * otp_resend and refresh (Sprint 3 verification, blocker B1) - and the
 * password reset (M2-4-04 / TC_AUTH_016).
 * Failed sign-ins are audited as 'login_failed' with result 'failure'; the
 * actor is the account when the email exists and NULL when it does not.
 * otp_verify / otp_resend / refresh keep that same rule: actor is the account
 * when it can be resolved and NULL when it cannot, so verifying a code for an
 * unknown identifier never reveals that the account does not exist.
 */
export const USER_ACTIONS = [
  'register',
  'login',
  'login_failed',
  // Two-step sign-in: the password cleared, the emailed code is on its way.
  'login_otp_issued',
  'logout',
  'otp_verify',
  'otp_resend',
  'refresh',
  'password_reset',
  // Signed-in management of the person's own sign-in details.
  'password_change',
  'contact_code_sent',
  'contact_verify',
  'contact_change',
  'name_change',
  'logo_upload',
  'logo_delete',
  'application_create',
  'application_withdraw',
  'application_status',
  'notification_create',
  'notification_read',
  'notification_read_all',
  // M2-4-06: an organisation and its one admin sign up together.
  'org_register',
  // A page admin removes a person's self-declared link to their page.
  'affiliation_remove',
  // A person links / unlinks their profile to a page (their choice to be listed).
  'affiliation_link',
  'affiliation_unlink',
  // Sprint 6 notifications: a person changing what the bell and email send them.
  'notification_pref_change',
  'notification_mark_all_read',
  // "Clear all" in the bell: every notification removed from the person's list.
  'notification_clear_all',
  // One notification removed from the person's list.
  'notification_delete',
  // A person ends a connection without blocking.
  'connection_remove',
  // Sprint 6 networking: connections, blocks and organisation follows.
  'connection_request',
  'connection_accept',
  'connection_decline',
  'connection_withdraw',
  'connection_block',
  'connection_unblock',
  'org_follow',
  'org_unfollow',
  // Institution associations (consented, both sides): every state change.
  'association_request',
  'association_invite',
  'association_approve',
  'association_reject',
  'association_accept',
  'association_decline',
  'association_cancel',
  'association_withdraw',
  'association_remove',
  'association_type_change',
  // The institution sets a confirmed person's department, course and admission year.
  'association_details_change',
  // Institution-reported patent statistics, and a post's audience (public /
  // institution-only) changing after it was created.
  'institution_patents_update',
  'post_audience_change',
  'post_access_policy_change',
  'post_lifecycle_change',
  // Custom alerts a person builds for themselves.
  'alert_create',
  'alert_update',
  'alert_delete',
  // Date of birth set or corrected, and a person erasing their own account.
  'dob_set',
  'account_delete',
  // Sprint 6 login activity: a person ending a session, or every other
  // session, from their own settings.
  'login_activity_session_revoked',
  'login_activity_sessions_revoked',
  // Document access control (Update 2): the owner choosing who may read a
  // file, a reader asking, and every watermarked copy handed out (the trace
  // behind the watermark's id).
  'attachment_access_change',
  // The background malware scan of a post attachment: malware found, or the
  // file could not be scanned. The row and file are deleted 30 days later.
  'attachment_infected',
  'attachment_scan_failed',
  'resume_infected',
  'resume_scan_failed',
  // A resume upload updated the person's own profile (counts only, no content).
  'profile_resume_import',
  'profile_resume_review',
  'logo_infected',
  'logo_scan_failed',
  // Pictures (profile photo, cover, logo, post pictures): uploaded, refused by
  // the virus scan or the image rules, deleted by their owner.
  'media_upload',
  'media_rejected',
  'media_delete',
  'document_access_request',
  'document_access_approve',
  'document_access_reject',
  'document_access_revoke',
  'document_download',
  // A private file leaving the platform (media gap audit H2, 26 Nov 2026): a
  // post attachment downloaded by anyone, and an applicant's resume downloaded
  // by the organisation or person they applied to. The actor is the reader;
  // the entity is the file (attachment) or the applicant (resume).
  'attachment_download',
  'resume_download',
  // NDA gating (objective #5): a reader signing for a protected project, and
  // the owner approving or withdrawing that access.
  'nda_sign',
  'nda_approve',
  'nda_revoke',
  // The owner of an NDA-gated post confirming they own or represent the
  // invention and consenting to publish it (with the wording version).
  'ip_publication_consent',
  // Settings -> Emails: a secondary address added, proved by its code,
  // removed, or made the sign-in (primary) address.
  'email_add',
  'email_verify',
  'email_remove',
  'email_primary_change',
  // Messaging (docs/features/direct-messaging-spec.md §7): settings changes
  // (a record of consent), clearing a chat, reports, request decisions and a
  // block made from a chat. Never the message text.
  'messaging_settings_change',
  'chat_clear',
  'chat_report',
  'chat_request_accept',
  'chat_request_decline',
  'chat_block',
  'chat_message_edit',
  'chat_message_delete_for_me',
  'chat_message_unsend',
] as const;

export type UserActionKind = (typeof USER_ACTIONS)[number];

/**
 * The verified work-email tick, granted or taken away by the system
 * (DomainVerificationService): after an email is proved, removed or changed,
 * or when the free-mail domain list changes.
 */
export const BADGE_EVENTS = ['verified_badge_granted', 'verified_badge_revoked'] as const;

export type BadgeEventKind = (typeof BADGE_EVENTS)[number];

/**
 * Events the platform records about an organisation without a person deciding
 * (M2-4-06): the domain proved by the work-email code, and a same-name signal
 * for the later platform-admin review.
 */
export const ORG_EVENTS = [
  'org_domain_verified',
  'org_duplicate_name_flag',
] as const;

export type OrgEventKind = (typeof ORG_EVENTS)[number];

/**
 * Google sign-in (M2-4-07). A Google sign-in is audited with the normal
 * actions - 'login' on success, 'login_failed' (result failure, with the
 * reason) on refusal, 'register' when a new account is created - plus this
 * one when a Google identity is linked to an account that already existed.
 */
export const GOOGLE_EVENTS = ['google_link'] as const;

export type GoogleEventKind = (typeof GOOGLE_EVENTS)[number];

export type AuditActionKind =
  | AdminActionKind
  | UserActionKind
  | OrgEventKind
  | GoogleEventKind
  | BadgeEventKind;

/**
 * Anything with the auditLog delegate: the PrismaService itself, or the `tx`
 * client inside prisma.$transaction(). Passing `tx` makes the audit row part
 * of the caller's transaction, so the action and its trace commit or roll
 * back together.
 */
export type AuditWriter = Pick<Prisma.TransactionClient, 'auditLog'>;

/** Legal values for audit_log.actor_type - a CHECK constraint in the DB. */
export const ACTOR_TYPES = ['user', 'admin', 'system'] as const;

export type ActorType = (typeof ACTOR_TYPES)[number];

/** Outcome of the audited action (audit_log.result, Master doc 9.4.1). */
export type AuditResult = 'success' | 'failure';

export interface LogActionInput {
  /** Omit when there is no account to blame (e.g. a failed sign-in for an unknown email). */
  actorId?: string;
  /** Defaults to 'admin' - this service exists for admin decisions. */
  actorType?: ActorType;
  action: AuditActionKind;
  entityType: string;
  entityId?: string;
  /** Defaults to 'success'. */
  result?: AuditResult;
  /** Stable id of the login session behind this action; omit for system actions and failed logins. */
  sessionId?: string;
  oldValue?: unknown;
  newValue?: unknown;
  ipAddress?: string;
  userAgent?: string;
}

export interface AuditSearch {
  actorId?: string;
  ipAddress?: string;
  action?: string;
  entityType?: string;
  entityId?: string;
  from?: Date;
  to?: Date;
}

/**
 * Write path for the append-only audit_log trail
 * (IIHub_Database_Schema.xlsx 7.3.16.8).
 *
 * Deliberately exposes no update() or delete(): audit_log is written once and
 * never mutated. A BEFORE UPDATE OR DELETE trigger in the migration enforces
 * the same rule at the database, so the guarantee holds even for callers that
 * bypass this service.
 */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * The single call every mutating endpoint makes.
   *
   * There is no try/catch here on purpose: if the audit row cannot be written
   * the exception propagates and the caller's action is treated as failed.
   * Silently swallowing it would let actions happen without a trace.
   *
   * Pass the `tx` client of an open transaction as `db` to make the audit
   * row atomic with the action it records.
   */
  async logAction(
    input: LogActionInput,
    db: AuditWriter = this.prisma,
  ): Promise<void> {
    await db.auditLog.create({
      data: {
        actorId: input.actorId,
        actorType: input.actorType ?? 'admin',
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        oldValue: input.oldValue as Prisma.InputJsonValue | undefined,
        newValue: input.newValue as Prisma.InputJsonValue | undefined,
        ipAddress: input.ipAddress,
        userAgent: input.userAgent,
        result: input.result ?? 'success',
        sessionId: input.sessionId,
      },
    });
  }

  async listByTarget(
    entityType: string,
    entityId: string,
  ): Promise<AuditLog[]> {
    return this.prisma.auditLog.findMany({
      where: { entityType, entityId },
      orderBy: { timestamp: 'asc' },
    });
  }

  /**
   * TC_ADM_004 step 2: "Search logs by User ID, IP Address, and Action Type".
   *
   * Filters are optional and ANDed together. `action` is deliberately a plain
   * string rather than AdminActionKind - searching for a value that was never
   * written is a legitimate query and should return an empty list, not fail to
   * compile.
   */
  async search(query: AuditSearch, limit = 100): Promise<AuditLog[]> {
    const where: Prisma.AuditLogWhereInput = {};
    if (query.actorId) where.actorId = query.actorId;
    if (query.ipAddress) where.ipAddress = query.ipAddress;
    if (query.action) where.action = query.action;
    if (query.entityType) where.entityType = query.entityType;
    if (query.entityId) where.entityId = query.entityId;
    if (query.from || query.to) {
      where.timestamp = {
        ...(query.from ? { gte: query.from } : {}),
        ...(query.to ? { lte: query.to } : {}),
      };
    }

    return this.prisma.auditLog.findMany({
      where,
      orderBy: { timestamp: 'desc' },
      take: limit,
    });
  }
}
