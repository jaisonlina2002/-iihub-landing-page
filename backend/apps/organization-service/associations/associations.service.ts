import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import { AuditService, type AuditActionKind } from '../../../libs/audit/audit.service';
import { isAdult } from '../../../libs/common/age';
import { Prisma } from '../../../libs/database/generated/prisma/client';
import { NotificationType } from '../../notification-service/notifications/notification-types';
import { NotificationsService } from '../../notification-service/notifications/notifications.service';
import { istToday } from '../organisation/org-dashboard.service';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';

/**
 * Institution associations (Institution Workspace step 3): a consented
 * relationship between a person and an institution.
 *
 *   - Either side starts it: a person REQUESTS from the institution's page; the
 *     institution INVITES only people who already name it in their education
 *     (so an institution can never search the whole platform for people).
 *   - The other side must agree: pending -> active, or rejected.
 *   - Either side ends it: the person withdraws, the institution removes (the
 *     person is told). A pending row can be cancelled by the side that started it.
 *   - The institution may change the relationship type; the person is told.
 *   - Adults only: a request or invite needs a known date of birth, 18 or older
 *     (docs/legal/india-privacy-baseline.md rule 5).
 *
 * Every change is one conditional UPDATE (the status it leaves is part of the
 * WHERE), so two clicks or two admins can never both win; the loser gets 409,
 * and repeating a change that already happened returns the row unchanged. The
 * audit row is written in the same transaction (ids only, no names). The
 * notification is best effort, after the commit.
 */

export const RELATIONSHIP_TYPES = [
  'current_student',
  'alumni',
  'research_scholar',
  'faculty',
  'visiting_student',
  'other',
] as const;
export type RelationshipType = (typeof RELATIONSHIP_TYPES)[number];
export const ASSOCIATION_STATUSES = ['pending', 'active', 'rejected', 'withdrawn'] as const;
export type AssociationStatus = (typeof ASSOCIATION_STATUSES)[number];
type Side = 'student' | 'institution';

export const ASSOCIATIONS_DEFAULT = 20;
export const ASSOCIATIONS_MAX = 50;

/**
 * Student Directory: every confirmed relationship except faculty (faculty are
 * staff, not students; they stay in the "All confirmed" list).
 */
export const STUDENT_DIRECTORY_TYPES = RELATIONSHIP_TYPES.filter((t) => t !== 'faculty');
/** The academic-year filter: 1st to 4th year, or alumni. */
export const DIRECTORY_YEARS = ['1', '2', '3', '4', 'alumni'] as const;
export type DirectoryYear = (typeof DIRECTORY_YEARS)[number];
/** The longest name / department / course search text. */
export const DIRECTORY_SEARCH_MAX = 80;
/** Earliest admission year the institution can record. */
export const ADMISSION_YEAR_MIN = 1950;

/**
 * The calendar year the current academic year started in. Indian academic
 * years start in June (IST): on 20 Nov 2026 it is 2026, on 10 Mar 2027 still 2026.
 */
export function academicYearStart(now: Date = new Date()): number {
  const ist = istToday(now);
  return ist.getUTCMonth() >= 5 ? ist.getUTCFullYear() : ist.getUTCFullYear() - 1;
}

/**
 * Which year of study a person admitted in `admissionYear` is in now: 1 for
 * this academic year's intake. Null when unknown, in the future, or for alumni.
 */
export function yearOfStudy(admissionYear: number | null, relationshipType: string, now: Date = new Date()): number | null {
  if (admissionYear === null || relationshipType === 'alumni') return null;
  const year = academicYearStart(now) - admissionYear + 1;
  return year >= 1 ? year : null;
}

/** How a relationship type reads in a notification. */
const TYPE_LABEL: Record<RelationshipType, string> = {
  current_student: 'current student',
  alumni: 'alumni',
  research_scholar: 'research scholar',
  faculty: 'faculty',
  visiting_student: 'visiting student',
  other: 'member',
};

export const ASSOCIATION_MESSAGES = {
  PAGE_NOT_FOUND: 'That institution page was not found.',
  NOT_FOUND: 'That association was not found.',
  NOT_ADULT: 'Only people aged 18 or over can be associated with an institution. Add your date of birth in your profile first.',
  PERSON_NOT_ADULT: 'This person cannot be invited.',
  ALREADY_OPEN: 'There is already a request or an active association with this institution.',
  NOT_A_CANDIDATE: 'You can only invite people who list your institution in their education.',
  WRONG_STATE: 'This association has already changed. Refresh to see where it stands.',
  SAME_TYPE: 'That is already the relationship type.',
  BAD_CURSOR: 'That page cursor is not valid.',
  NOTHING_TO_CHANGE: 'Send a department, course or admission year to change.',
  BAD_DEPARTMENT: "That department is not one of your institution's departments.",
  BAD_COURSE: "That course is not one of your institution's courses.",
  COURSE_NOT_IN_DEPARTMENT: 'That course belongs to a different department.',
  BAD_ADMISSION_YEAR: 'The admission year must be a year from 1950 to next year.',
} as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Cursor: base64url of "<updated_at ms>|<id>" in (updated_at DESC, id DESC) order. */
export function encodeAssociationCursor(row: { updatedAt: Date; id: string }): string {
  return Buffer.from(`${row.updatedAt.getTime()}|${row.id}`, 'utf8').toString('base64url');
}

export function decodeAssociationCursor(raw: string): { updatedAt: Date; id: string } {
  const [ms, id] = Buffer.from(raw, 'base64url').toString('utf8').split('|');
  if (!/^\d{1,15}$/.test(ms ?? '') || !UUID.test(id ?? '')) {
    throw new BadRequestException(ASSOCIATION_MESSAGES.BAD_CURSOR);
  }
  return { updatedAt: new Date(Number(ms)), id };
}

interface Context {
  ipAddress?: string;
  userAgent?: string;
}

const ROW_SELECT = {
  id: true,
  institutionId: true,
  userId: true,
  relationshipType: true,
  status: true,
  initiatedBy: true,
  endedBy: true,
  decidedAt: true,
  endedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.InstitutionAssociationSelect;
type Row = Prisma.InstitutionAssociationGetPayload<{ select: typeof ROW_SELECT }>;

/** What either side sees of one association. */
export interface AssociationView {
  id: string;
  relationshipType: string;
  status: string;
  initiatedBy: string;
  endedBy: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const view = (row: Row): AssociationView => ({
  id: row.id,
  relationshipType: row.relationshipType,
  status: row.status,
  initiatedBy: row.initiatedBy,
  endedBy: row.endedBy,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
});

/** The person, as the institution sees them: what they agreed to share, nothing more. */
const PERSON_SELECT = { fullName: true, username: true, avatarUrl: true, accountState: true, verificationBadge: true } as const;

/** Where a confirmed person sits in the institution (set by the institution). */
const DETAILS_SELECT = {
  departmentId: true,
  courseId: true,
  admissionYear: true,
  department: { select: { id: true, name: true } },
  course: { select: { id: true, name: true } },
} satisfies Prisma.InstitutionAssociationSelect;
type DetailsRow = Prisma.InstitutionAssociationGetPayload<{ select: typeof DETAILS_SELECT }>;

/** The directory's academic fields for one row. */
export interface AcademicDetails {
  department: { id: string; name: string } | null;
  course: { id: string; name: string } | null;
  admissionYear: number | null;
  /** 1 = first year this academic year; null when not known or alumni. */
  yearOfStudy: number | null;
}

function details(row: DetailsRow & { relationshipType: string }, now: Date = new Date()): AcademicDetails {
  return {
    department: row.department ? { id: row.department.id, name: row.department.name } : null,
    course: row.course ? { id: row.course.id, name: row.course.name } : null,
    admissionYear: row.admissionYear,
    yearOfStudy: yearOfStudy(row.admissionYear, row.relationshipType, now),
  };
}

/** A move from one status to another, by one side. */
interface Move {
  /** Statuses the row may be in for this move. */
  from: AssociationStatus[];
  to: AssociationStatus;
  by: Side;
  /** Only rows the OTHER side started (answering) or THIS side started (cancelling). */
  initiatedBy?: Side;
  action: AuditActionKind;
}

@Injectable()
export class AssociationsService {
  private readonly logger = new Logger(AssociationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  /* ================================================================ person */

  /** The person asks an institution to confirm them. */
  async request(userId: string, slug: string, relationshipType: RelationshipType, context: Context = {}) {
    const institution = await this.findInstitution(slug);
    await this.assertAdult(userId, ASSOCIATION_MESSAGES.NOT_ADULT);

    const row = await this.createOpen(
      { institutionId: institution.id, userId, relationshipType, initiatedBy: 'student' },
      { actorId: userId, action: 'association_request', context },
    );
    await this.notifyAdmins(institution.id, {
      type: NotificationType.ASSOCIATION_REQUEST,
      title: `A person asked to join as ${TYPE_LABEL[relationshipType]}`,
      actorId: userId,
      association: row,
    });
    return { association: view(row), institution: this.pageOf(institution) };
  }

  /** Where the person stands with one institution (the page's button). */
  async statusWith(userId: string, slug: string) {
    const institution = await this.findInstitution(slug);
    const [open, me] = await Promise.all([
      this.prisma.institutionAssociation.findFirst({
        where: { institutionId: institution.id, userId, status: { in: ['pending', 'active'] } },
        select: ROW_SELECT,
      }),
      this.prisma.user.findUnique({ where: { id: userId }, select: { dateOfBirth: true } }),
    ]);
    return {
      institution: this.pageOf(institution),
      association: open ? view(open) : null,
      // The page explains why the button is missing rather than letting a request fail.
      eligible: isAdult(me?.dateOfBirth),
    };
  }

  /** "My institutions": every association of the person, newest change first. */
  async mine(userId: string, opts: { cursor?: string; limit?: number }) {
    const take = clampLimit(opts.limit);
    const after = opts.cursor ? decodeAssociationCursor(opts.cursor) : null;
    const rows = await this.prisma.institutionAssociation.findMany({
      where: { userId, ...(after ? keysetAfter(after) : {}) },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: take + 1,
      select: {
        ...ROW_SELECT,
        institution: { select: { slug: true, name: true, logoUrl: true, city: true } },
      },
    });
    const visible = rows.slice(0, take);
    return {
      associations: visible.map((row) => ({
        ...view(row),
        institution: {
          id: row.institutionId,
          slug: row.institution.slug,
          name: row.institution.name,
          logoUrl: row.institution.logoUrl,
          city: row.institution.city,
        },
      })),
      nextCursor: rows.length > take ? encodeAssociationCursor(visible[visible.length - 1]) : null,
    };
  }

  /** The person accepts an institution's invite. */
  accept(userId: string, id: string, context: Context = {}) {
    return this.personMove(userId, id, context, {
      from: ['pending'],
      to: 'active',
      by: 'student',
      initiatedBy: 'institution',
      action: 'association_accept',
    });
  }

  /** The person declines an institution's invite. */
  decline(userId: string, id: string, context: Context = {}) {
    return this.personMove(userId, id, context, {
      from: ['pending'],
      to: 'rejected',
      by: 'student',
      initiatedBy: 'institution',
      action: 'association_decline',
    });
  }

  /** The person cancels their own request, or leaves an active association. */
  async withdraw(userId: string, id: string, context: Context = {}) {
    const current = await this.prisma.institutionAssociation.findFirst({
      where: { id, userId },
      select: { status: true, initiatedBy: true },
    });
    if (!current) throw new NotFoundException(ASSOCIATION_MESSAGES.NOT_FOUND);
    // A pending invite from the institution is declined, not withdrawn.
    if (current.status === 'pending' && current.initiatedBy === 'institution') {
      throw new ConflictException(ASSOCIATION_MESSAGES.WRONG_STATE);
    }
    return this.personMove(userId, id, context, {
      from: current.status === 'pending' ? ['pending'] : ['active'],
      to: 'withdrawn',
      by: 'student',
      ...(current.status === 'pending' ? { initiatedBy: 'student' as const } : {}),
      action: current.status === 'pending' ? 'association_cancel' : 'association_withdraw',
    });
  }

  private async personMove(userId: string, id: string, context: Context, move: Move) {
    const row = await this.move({ id, userId }, move, userId, context);
    if (row.changed && move.initiatedBy === 'institution') {
      // An answer to the institution's invite: tell its admins.
      await this.notifyAdmins(row.row.institutionId, {
        type: move.to === 'active' ? NotificationType.ASSOCIATION_ACCEPTED : NotificationType.ASSOCIATION_DECLINED,
        title: move.to === 'active' ? 'Your invite was accepted' : 'Your invite was declined',
        actorId: userId,
        association: row.row,
      });
    }
    return { association: view(row.row) };
  }

  /* ========================================================== institution */

  /**
   * The institution's directory. `status` defaults to active; `type` narrows
   * it. Newest change first, keyset cursor, hard limit. Shows only what the
   * person agreed to share by associating: name, username, photo, type.
   */
  async directory(
    institutionId: string,
    opts: { status?: AssociationStatus; type?: RelationshipType; cursor?: string; limit?: number },
  ) {
    const take = clampLimit(opts.limit);
    const after = opts.cursor ? decodeAssociationCursor(opts.cursor) : null;
    const status = opts.status ?? 'active';
    const [stats, rows] = await Promise.all([
      this.prisma.accountStats.findUnique({
        where: { accountType_accountId: { accountType: 'institution', accountId: institutionId } },
        select: { associationsActive: true, associationsPending: true },
      }),
      this.prisma.institutionAssociation.findMany({
        where: {
          institutionId,
          status,
          ...(opts.type ? { relationshipType: opts.type } : {}),
          ...(after ? keysetAfter(after) : {}),
        },
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        take: take + 1,
        select: { ...ROW_SELECT, user: { select: PERSON_SELECT } },
      }),
    ]);
    const visible = rows.slice(0, take);
    return {
      counts: { active: stats?.associationsActive ?? 0, pending: stats?.associationsPending ?? 0 },
      associations: visible
        // A suspended or deleted account is not shown.
        .filter((row) => row.user.accountState === 'active')
        .map((row) => ({
          ...view(row),
          person: {
            userId: row.userId,
            fullName: row.user.fullName,
            username: row.user.username ?? '',
            avatarUrl: row.user.avatarUrl,
            verified: row.user.verificationBadge,
          },
        })),
      nextCursor: rows.length > take ? encodeAssociationCursor(visible[visible.length - 1]) : null,
    };
  }

  /**
   * The Student Directory: confirmed (active) associations, faculty left out,
   * active accounts only. Filters combine: department, academic year (1..4
   * from the admission year, or alumni) and a search over name, department
   * and course. Newest change first, keyset cursor, hard limit. Each card shows
   * only name, username, photo, type and the details the institution set.
   */
  async studentDirectory(
    institutionId: string,
    opts: { department?: string; year?: DirectoryYear; q?: string; cursor?: string; limit?: number },
    now: Date = new Date(),
  ) {
    const take = clampLimit(opts.limit);
    const after = opts.cursor ? decodeAssociationCursor(opts.cursor) : null;
    const and: Prisma.InstitutionAssociationWhereInput[] = [];

    if (opts.year === 'alumni') {
      and.push({ relationshipType: 'alumni' });
    } else if (opts.year) {
      and.push({
        relationshipType: { in: STUDENT_DIRECTORY_TYPES.filter((t) => t !== 'alumni') },
        admissionYear: academicYearStart(now) - (Number(opts.year) - 1),
      });
    } else {
      and.push({ relationshipType: { in: [...STUDENT_DIRECTORY_TYPES] } });
    }
    if (opts.department) and.push({ departmentId: opts.department });

    const q = opts.q?.trim();
    if (q) {
      // Department and course names are the institution's own short lists:
      // resolve the matches first (bounded), then match the ids.
      const [departments, courses] = await Promise.all([
        this.prisma.institutionDepartment.findMany({
          where: { institutionId, name: { contains: q, mode: 'insensitive' } },
          select: { id: true },
          take: ASSOCIATIONS_MAX,
        }),
        this.prisma.institutionCourse.findMany({
          where: { institutionId, name: { contains: q, mode: 'insensitive' } },
          select: { id: true },
          take: ASSOCIATIONS_MAX,
        }),
      ]);
      and.push({
        OR: [
          { user: { fullName: { contains: q, mode: 'insensitive' } } },
          ...(departments.length ? [{ departmentId: { in: departments.map((d) => d.id) } }] : []),
          ...(courses.length ? [{ courseId: { in: courses.map((c) => c.id) } }] : []),
        ],
      });
    }
    if (after) and.push(keysetAfter(after));

    const rows = await this.prisma.institutionAssociation.findMany({
      where: {
        institutionId,
        status: 'active',
        // A suspended or deleted account is never listed.
        user: { accountState: 'active' },
        AND: and,
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: take + 1,
      select: {
        id: true,
        relationshipType: true,
        updatedAt: true,
        userId: true,
        ...DETAILS_SELECT,
        user: { select: { fullName: true, username: true, avatarUrl: true, verificationBadge: true } },
      },
    });
    const visible = rows.slice(0, take);
    return {
      students: visible.map((row) => ({
        id: row.id,
        relationshipType: row.relationshipType,
        person: {
          userId: row.userId,
          fullName: row.user.fullName,
          username: row.user.username ?? '',
          avatarUrl: row.user.avatarUrl,
          verified: row.user.verificationBadge,
        },
        ...details(row, now),
      })),
      nextCursor: rows.length > take ? encodeAssociationCursor(visible[visible.length - 1]) : null,
    };
  }

  /**
   * The institution sets a confirmed person's department, course and
   * admission year. `undefined` leaves a field as it is, `null` clears it.
   * Both ids must be the institution's own, and the course must belong to the
   * department (a course alone fills in its department; a new department
   * drops a course from another one). Repeating the same change is not an
   * error and writes no second audit row.
   */
  async updateDetails(
    institutionId: string,
    adminId: string,
    id: string,
    patch: { departmentId?: string | null; courseId?: string | null; admissionYear?: number | null },
    context: Context = {},
    now: Date = new Date(),
  ) {
    if (patch.departmentId === undefined && patch.courseId === undefined && patch.admissionYear === undefined) {
      throw new BadRequestException(ASSOCIATION_MESSAGES.NOTHING_TO_CHANGE);
    }
    if (
      patch.admissionYear !== undefined &&
      patch.admissionYear !== null &&
      (patch.admissionYear < ADMISSION_YEAR_MIN || patch.admissionYear > academicYearStart(now) + 1)
    ) {
      throw new BadRequestException(ASSOCIATION_MESSAGES.BAD_ADMISSION_YEAR);
    }

    const row = await this.prisma.$transaction(async (tx) => {
      const before = await tx.institutionAssociation.findFirst({
        where: { id, institutionId },
        select: { status: true, departmentId: true, courseId: true, admissionYear: true },
      });
      if (!before) throw new NotFoundException(ASSOCIATION_MESSAGES.NOT_FOUND);
      if (before.status !== 'active') throw new ConflictException(ASSOCIATION_MESSAGES.WRONG_STATE);

      const next = {
        departmentId: patch.departmentId !== undefined ? patch.departmentId : before.departmentId,
        courseId: patch.courseId !== undefined ? patch.courseId : before.courseId,
        admissionYear: patch.admissionYear !== undefined ? patch.admissionYear : before.admissionYear,
      };

      if (next.courseId) {
        const course = await tx.institutionCourse.findFirst({
          where: { id: next.courseId, institutionId },
          select: { departmentId: true },
        });
        if (!course) throw new BadRequestException(ASSOCIATION_MESSAGES.BAD_COURSE);
        if (course.departmentId) {
          if (patch.departmentId === undefined && patch.courseId !== undefined) {
            next.departmentId = course.departmentId;
          } else if (next.departmentId && next.departmentId !== course.departmentId) {
            if (patch.courseId !== undefined) throw new BadRequestException(ASSOCIATION_MESSAGES.COURSE_NOT_IN_DEPARTMENT);
            // A new department leaves the old course behind.
            next.courseId = null;
          }
        }
      }
      if (next.departmentId && next.departmentId !== before.departmentId) {
        const department = await tx.institutionDepartment.findFirst({
          where: { id: next.departmentId, institutionId },
          select: { id: true },
        });
        if (!department) throw new BadRequestException(ASSOCIATION_MESSAGES.BAD_DEPARTMENT);
      }

      const changed =
        next.departmentId !== before.departmentId ||
        next.courseId !== before.courseId ||
        next.admissionYear !== before.admissionYear;
      if (changed) {
        // The order key (updated_at) is left alone: editing details must not
        // reshuffle the directory under someone paging through it.
        const { count } = await tx.institutionAssociation.updateMany({
          where: { id, institutionId, status: 'active' },
          data: next,
        });
        if (count === 0) throw new ConflictException(ASSOCIATION_MESSAGES.WRONG_STATE);
        await this.audit.logAction(
          {
            actorId: adminId,
            actorType: 'user',
            action: 'association_details_change',
            entityType: 'institution_association',
            entityId: id,
            // Ids and the year only.
            oldValue: { departmentId: before.departmentId, courseId: before.courseId, admissionYear: before.admissionYear },
            newValue: next,
            ...context,
          },
          tx,
        );
      }
      return tx.institutionAssociation.findUniqueOrThrow({
        where: { id },
        select: { ...ROW_SELECT, ...DETAILS_SELECT },
      });
    });
    return { association: { ...view(row), ...details(row, now) } };
  }

  /**
   * People the institution may invite: those who name it in their education
   * (the People links), are listable (public profile, 18+) and have no open
   * association with it. Newest link first, keyset cursor.
   */
  async candidates(institutionId: string, opts: { cursor?: string; limit?: number }) {
    const take = clampLimit(opts.limit);
    const after = opts.cursor ? decodeCandidateCursor(opts.cursor) : null;
    const rows = await this.prisma.orgAffiliation.findMany({
      where: {
        accountType: 'institution',
        accountId: institutionId,
        relation: 'student',
        isPublic: true,
        listableFrom: { not: null, lte: istToday() },
        user: {
          accountState: 'active',
          institutionAssociations: { none: { institutionId, status: { in: ['pending', 'active'] } } },
        },
        ...(after
          ? {
              OR: [
                { updatedAt: { lt: after.updatedAt } },
                { updatedAt: after.updatedAt, userId: { lt: after.userId } },
              ],
            }
          : {}),
      },
      orderBy: [{ updatedAt: 'desc' }, { userId: 'desc' }],
      take: take + 1,
      select: {
        userId: true,
        title: true,
        current: true,
        startYear: true,
        endYear: true,
        updatedAt: true,
        user: { select: { fullName: true, username: true, avatarUrl: true, verificationBadge: true } },
      },
    });
    const visible = rows.slice(0, take);
    return {
      people: visible.map((row) => ({
        userId: row.userId,
        fullName: row.user.fullName,
        username: row.user.username ?? '',
        avatarUrl: row.user.avatarUrl,
        verified: row.user.verificationBadge,
        title: row.title,
        current: row.current,
        startYear: row.startYear,
        endYear: row.endYear,
        // What the invite will most likely be: still studying, or finished.
        suggestedType: (row.current ? 'current_student' : 'alumni') as RelationshipType,
      })),
      nextCursor:
        rows.length > take
          ? Buffer.from(`${visible[visible.length - 1].updatedAt.getTime()}|${visible[visible.length - 1].userId}`, 'utf8').toString('base64url')
          : null,
    };
  }

  /** The institution invites a candidate to confirm the relationship. */
  async invite(
    institutionId: string,
    adminId: string,
    personId: string,
    relationshipType: RelationshipType,
    context: Context = {},
  ) {
    const candidate = await this.prisma.orgAffiliation.findFirst({
      where: {
        accountType: 'institution',
        accountId: institutionId,
        userId: personId,
        relation: 'student',
        isPublic: true,
        listableFrom: { not: null, lte: istToday() },
        user: { accountState: 'active' },
      },
      select: { userId: true },
    });
    if (!candidate) throw new NotFoundException(ASSOCIATION_MESSAGES.NOT_A_CANDIDATE);
    // listable_from already means 18+, but check the live date of birth too.
    await this.assertAdult(personId, ASSOCIATION_MESSAGES.PERSON_NOT_ADULT);

    const row = await this.createOpen(
      { institutionId, userId: personId, relationshipType, initiatedBy: 'institution' },
      { actorId: adminId, action: 'association_invite', context },
    );
    await this.notifyPerson(row, {
      type: NotificationType.ASSOCIATION_INVITE,
      title: `An institution invited you to confirm you are its ${TYPE_LABEL[relationshipType]}`,
      actorId: adminId,
    });
    return { association: view(row) };
  }

  /** The institution approves a person's request. */
  async approve(institutionId: string, adminId: string, id: string, context: Context = {}) {
    const result = await this.move(
      { id, institutionId },
      { from: ['pending'], to: 'active', by: 'institution', initiatedBy: 'student', action: 'association_approve' },
      adminId,
      context,
    );
    if (result.changed) {
      await this.notifyPerson(result.row, {
        type: NotificationType.ASSOCIATION_ACCEPTED,
        title: 'Your institution confirmed your request',
        actorId: adminId,
      });
    }
    return { association: view(result.row) };
  }

  /** The institution rejects a person's request. */
  async reject(institutionId: string, adminId: string, id: string, context: Context = {}) {
    const result = await this.move(
      { id, institutionId },
      { from: ['pending'], to: 'rejected', by: 'institution', initiatedBy: 'student', action: 'association_reject' },
      adminId,
      context,
    );
    if (result.changed) {
      await this.notifyPerson(result.row, {
        type: NotificationType.ASSOCIATION_DECLINED,
        title: 'Your institution did not confirm your request',
        actorId: adminId,
      });
    }
    return { association: view(result.row) };
  }

  /**
   * The institution ends an association: cancels its own pending invite, or
   * removes an active one (the person is told).
   */
  async remove(institutionId: string, adminId: string, id: string, context: Context = {}) {
    const current = await this.prisma.institutionAssociation.findFirst({
      where: { id, institutionId },
      select: { status: true, initiatedBy: true },
    });
    if (!current) throw new NotFoundException(ASSOCIATION_MESSAGES.NOT_FOUND);
    // A pending request from the person is rejected, not removed.
    if (current.status === 'pending' && current.initiatedBy === 'student') {
      throw new ConflictException(ASSOCIATION_MESSAGES.WRONG_STATE);
    }
    const cancelling = current.status === 'pending';
    const result = await this.move(
      { id, institutionId },
      {
        from: cancelling ? ['pending'] : ['active'],
        to: 'withdrawn',
        by: 'institution',
        ...(cancelling ? { initiatedBy: 'institution' as const } : {}),
        action: cancelling ? 'association_cancel' : 'association_remove',
      },
      adminId,
      context,
    );
    if (result.changed && !cancelling) {
      await this.notifyPerson(result.row, {
        type: NotificationType.ASSOCIATION_REMOVED,
        title: 'An institution removed your association',
        actorId: adminId,
      });
    }
    return { association: view(result.row) };
  }

  /** The institution changes an active association's type (e.g. student to alumni); the person is told. */
  async changeType(
    institutionId: string,
    adminId: string,
    id: string,
    relationshipType: RelationshipType,
    context: Context = {},
  ) {
    const row = await this.prisma.$transaction(async (tx) => {
      const before = await tx.institutionAssociation.findFirst({
        where: { id, institutionId },
        select: ROW_SELECT,
      });
      if (!before) throw new NotFoundException(ASSOCIATION_MESSAGES.NOT_FOUND);
      if (before.status !== 'active') throw new ConflictException(ASSOCIATION_MESSAGES.WRONG_STATE);
      if (before.relationshipType === relationshipType) throw new ConflictException(ASSOCIATION_MESSAGES.SAME_TYPE);

      const { count } = await tx.institutionAssociation.updateMany({
        where: { id, institutionId, status: 'active', relationshipType: before.relationshipType },
        data: { relationshipType, updatedAt: new Date() },
      });
      if (count === 0) throw new ConflictException(ASSOCIATION_MESSAGES.WRONG_STATE);
      await this.audit.logAction(
        {
          actorId: adminId,
          actorType: 'user',
          action: 'association_type_change',
          entityType: 'institution_association',
          entityId: id,
          oldValue: { relationshipType: before.relationshipType },
          newValue: { relationshipType },
          ...context,
        },
        tx,
      );
      return tx.institutionAssociation.findUniqueOrThrow({ where: { id }, select: ROW_SELECT });
    });
    await this.notifyPerson(row, {
      type: NotificationType.ASSOCIATION_UPDATED,
      title: `An institution now lists you as ${TYPE_LABEL[relationshipType as RelationshipType]}`,
      actorId: adminId,
      eventSuffix: `${relationshipType}:${row.updatedAt.getTime()}`,
    });
    return { association: view(row) };
  }

  /* ============================================================== helpers */

  /** Inserts a pending row; the open-row unique index turns a duplicate into 409. */
  private async createOpen(
    data: { institutionId: string; userId: string; relationshipType: RelationshipType; initiatedBy: Side },
    audit: { actorId: string; action: AuditActionKind; context: Context },
  ): Promise<Row> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const row = await tx.institutionAssociation.create({
          data: { ...data, status: 'pending' },
          select: ROW_SELECT,
        });
        await this.audit.logAction(
          {
            actorId: audit.actorId,
            actorType: 'user',
            action: audit.action,
            entityType: 'institution_association',
            entityId: row.id,
            // Ids only: no names in the log (privacy baseline rule 8).
            newValue: {
              institutionId: data.institutionId,
              userId: data.userId,
              relationshipType: data.relationshipType,
              status: 'pending',
            },
            ...audit.context,
          },
          tx,
        );
        return row;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException(ASSOCIATION_MESSAGES.ALREADY_OPEN);
      }
      throw error;
    }
  }

  /**
   * One status change as a conditional UPDATE. `scope` limits it to the
   * caller's own rows (their user id, or their institution). Returns the row
   * and whether this call changed it: repeating a change that already
   * happened is not an error.
   */
  private async move(
    scope: { id: string; userId?: string; institutionId?: string },
    move: Move,
    actorId: string,
    context: Context,
  ): Promise<{ row: Row; changed: boolean }> {
    return this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const closing = move.to === 'rejected' || move.to === 'withdrawn';
      const { count } = await tx.institutionAssociation.updateMany({
        where: {
          ...scope,
          status: { in: move.from },
          ...(move.initiatedBy ? { initiatedBy: move.initiatedBy } : {}),
        },
        data: {
          status: move.to,
          updatedAt: now,
          ...(move.to === 'active' || move.to === 'rejected' ? { decidedAt: now } : {}),
          ...(closing ? { endedBy: move.by, endedAt: now } : {}),
        },
      });
      const row = await tx.institutionAssociation.findFirst({ where: scope, select: ROW_SELECT });
      if (!row) throw new NotFoundException(ASSOCIATION_MESSAGES.NOT_FOUND);
      if (count === 0) {
        // Already done by this side (a double click, a retry): same answer, no second audit row.
        if (row.status === move.to && (!closing || row.endedBy === move.by)) return { row, changed: false };
        throw new ConflictException(ASSOCIATION_MESSAGES.WRONG_STATE);
      }
      await this.audit.logAction(
        {
          actorId,
          actorType: 'user',
          action: move.action,
          entityType: 'institution_association',
          entityId: row.id,
          oldValue: { status: move.from.length === 1 ? move.from[0] : move.from.join('|') },
          newValue: { status: move.to },
          ...context,
        },
        tx,
      );
      if (move.to === 'active') await this.prefillAdmissionYear(tx, row);
      return { row, changed: true };
    });
  }

  /**
   * When an association becomes active, the admission year starts as the
   * start year of the person's own PUBLIC People link to this institution (a
   * student link only). Never overwrites a year the institution already set;
   * the admin can correct it. Nothing from a private profile is read.
   */
  private async prefillAdmissionYear(tx: Prisma.TransactionClient, row: Row): Promise<void> {
    const link = await tx.orgAffiliation.findUnique({
      where: {
        accountType_accountId_userId: { accountType: 'institution', accountId: row.institutionId, userId: row.userId },
      },
      select: { relation: true, isPublic: true, startYear: true },
    });
    const year = link?.startYear;
    if (!link || !link.isPublic || link.relation !== 'student' || !year) return;
    if (year < ADMISSION_YEAR_MIN || year > academicYearStart() + 1) return;
    await tx.institutionAssociation.updateMany({
      where: { id: row.id, admissionYear: null },
      data: { admissionYear: year },
    });
  }

  private async assertAdult(userId: string, message: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { dateOfBirth: true, accountState: true },
    });
    if (!user || user.accountState !== 'active' || !isAdult(user.dateOfBirth)) {
      throw new ForbiddenException(message);
    }
  }

  private async findInstitution(slug: string) {
    const inst = await this.prisma.institution.findFirst({
      where: { slug, status: 'approved', deletedAt: null },
      select: { institutionId: true, slug: true, name: true, logoUrl: true, city: true },
    });
    if (!inst) throw new NotFoundException(ASSOCIATION_MESSAGES.PAGE_NOT_FOUND);
    return { id: inst.institutionId, slug: inst.slug, name: inst.name, logoUrl: inst.logoUrl, city: inst.city };
  }

  private pageOf(inst: { id: string; slug: string | null; name: string; logoUrl: string | null }) {
    return { id: inst.id, slug: inst.slug, name: inst.name, logoUrl: inst.logoUrl };
  }

  /** Tells the person; never undoes the change it reports. */
  private async notifyPerson(
    row: Row,
    note: { type: string; title: string; actorId: string; eventSuffix?: string },
  ): Promise<void> {
    try {
      await this.notifications.write({
        userId: row.userId,
        type: note.type,
        title: note.title,
        actorId: note.actorId,
        entityType: 'institution_association',
        entityId: row.id,
        eventId: this.notifications.eventIdFor('association', row.id, note.type, note.eventSuffix ?? row.status),
        data: { institutionId: row.institutionId, relationshipType: row.relationshipType, status: row.status },
      });
    } catch (error) {
      this.logger.warn(`association.notify.failed ${error instanceof Error ? error.message : 'unknown'}`);
    }
  }

  /** Tells the institution's admins (one today); never undoes the change it reports. */
  private async notifyAdmins(
    institutionId: string,
    note: { type: string; title: string; actorId: string; association: Row },
  ): Promise<void> {
    try {
      const admins = await this.prisma.institutionMember.findMany({
        where: { institutionId, role: 'admin', status: 'active' },
        select: { userId: true },
        take: 10,
      });
      for (const admin of admins) {
        await this.notifications.write({
          userId: admin.userId,
          type: note.type,
          title: note.title,
          actorId: note.actorId,
          entityType: 'institution_association',
          entityId: note.association.id,
          eventId: this.notifications.eventIdFor('association', note.association.id, note.type, admin.userId),
          data: { relationshipType: note.association.relationshipType, status: note.association.status },
        });
      }
    } catch (error) {
      this.logger.warn(`association.notify.failed ${error instanceof Error ? error.message : 'unknown'}`);
    }
  }
}

function clampLimit(limit?: number): number {
  return Math.min(Math.max(limit ?? ASSOCIATIONS_DEFAULT, 1), ASSOCIATIONS_MAX);
}

/** Rows strictly after the cursor in (updated_at DESC, id DESC). */
function keysetAfter(after: { updatedAt: Date; id: string }): Prisma.InstitutionAssociationWhereInput {
  return {
    OR: [
      { updatedAt: { lt: after.updatedAt } },
      { updatedAt: after.updatedAt, id: { lt: after.id } },
    ],
  };
}

function decodeCandidateCursor(raw: string): { updatedAt: Date; userId: string } {
  const [ms, id] = Buffer.from(raw, 'base64url').toString('utf8').split('|');
  if (!/^\d{1,15}$/.test(ms ?? '') || !UUID.test(id ?? '')) {
    throw new BadRequestException(ASSOCIATION_MESSAGES.BAD_CURSOR);
  }
  return { updatedAt: new Date(Number(ms)), userId: id };
}
