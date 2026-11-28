import type Redis from 'ioredis';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';

import { AuditService, type AuditActionKind } from '../../../libs/audit/audit.service';
import { decodeCursor, encodeCursor } from '../../../libs/common/keyset-cursor';
import { Prisma } from '../../../libs/database/generated/prisma/client';
import { NotificationType } from '../../notification-service/notifications/notification-types';
import { NotificationsService } from '../../notification-service/notifications/notifications.service';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { profileView } from '../../profile-service/people/profile-access';
import {
  buildHowMet,
  educationEntry,
  HOW_MET_OTHER_MAX,
  howMetForReceiver,
  samePlace,
  workEntry,
  type HowMetContext,
  type HowMetForReceiver,
  type HowMetKind,
  type PlaceEntry,
} from './how-met';
import { findSuggestions, type SuggestionCandidate } from './suggestions.query';
import {
  connectionPage,
  connectionSummary,
  type ConnectionListOptions,
  type ConnectionSummary,
  type SharedPlace,
} from './connection-groups.query';

/** The sender's answer to "How do you know them?", as the client sends it. */
export interface HowMetInput {
  kind: HowMetKind;
  placeId?: string | null;
  placeName?: string | null;
  other?: string | null;
}

interface HowMetFields {
  howMetKind: string | null;
  howMetPlaceId: string | null;
  howMetPlaceName: string | null;
  howMetOther: string | null;
}

/** The answer is kept only while the request is open. */
const CLEARED_HOW_MET: HowMetFields = { howMetKind: null, howMetPlaceId: null, howMetPlaceName: null, howMetOther: null };

/** A request nobody answered in this long is treated as expired. */
export const PENDING_TTL_DAYS = 10;
/** After a decline the requester waits this long before asking again. */
export const DECLINE_COOLDOWN_DAYS = 30;
/** After withdrawing a request the sender waits this long before asking the same person again. */
export const WITHDRAW_COOLDOWN_DAYS = 7;
export const MAX_PAGE = 50;
/** How long a person's suggestions are kept before they are worked out again. */
export const SUGGESTIONS_TTL_SECONDS = 600;
const DAY_MS = 86_400_000;

const PERSON_SELECT = {
  id: true,
  fullName: true,
  username: true,
  avatarUrl: true,
  location: true,
  verificationBadge: true,
} as const;

type PersonRow = Prisma.UserGetPayload<{ select: typeof PERSON_SELECT }>;
/** A person as the network screens show them; `verified` is the work-email tick. */
type Person = Omit<PersonRow, 'verificationBadge'> & { verified: boolean };

interface Row {
  id: string;
  requesterId: string;
  addresseeId: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
}

/** The most people one status batch answers for (a feed page is 20). */
export const MAX_STATUS_BATCH = 50;

/**
 * How `userId` stands with the other person of one connection row: the one rule
 * behind the Connect button. A block by them reads as none, so it is never revealed;
 * an expired or declined request reads as none.
 */
function stateFor(row: Row | null, userId: string) {
  if (!row) return { state: 'none' as const };
  const mine = row.requesterId === userId;
  if (row.status === 'accepted') return { state: 'connected' as const, id: row.id };
  if (row.status === 'blocked') return mine ? { state: 'blocked' as const, id: row.id } : { state: 'none' as const };
  if (row.status === 'pending') {
    const expired = Date.now() - row.createdAt.getTime() > PENDING_TTL_DAYS * DAY_MS;
    if (expired) return { state: 'none' as const };
    return { state: mine ? ('outgoing' as const) : ('incoming' as const), id: row.id };
  }
  // declined or withdrawn: none. The sender also learns when they may ask again
  // (the button says so instead of failing on the click).
  const until = retryAfter(row, userId);
  return until && until.getTime() > Date.now()
    ? { state: 'none' as const, retryAfter: until.toISOString() }
    : { state: 'none' as const };
}

/** When the sender of a declined or withdrawn request may ask the same person again; null if not held back. */
function retryAfter(row: Row, userId: string): Date | null {
  if (row.requesterId !== userId) return null; // only the one who asked waits
  if (row.status === 'withdrawn') return new Date(row.updatedAt.getTime() + WITHDRAW_COOLDOWN_DAYS * DAY_MS);
  if (row.status === 'declined') return new Date(row.updatedAt.getTime() + DECLINE_COOLDOWN_DAYS * DAY_MS);
  return null;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

/**
 * Connections between people (Sprint 6, M2-6-03).
 *
 * One row per pair, whichever side asked first (a database index guarantees
 * it, so two simultaneous requests cannot both win). Every state change is
 * written to the audit log in the same transaction as the change; the
 * notification goes out afterwards and can fail without undoing anything.
 */
@Injectable()
export class RelationshipsService {
  private readonly logger = new Logger(RelationshipsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Optional() private readonly notifications?: NotificationsService,
    @Optional() @Inject(REDIS_CLIENT) private readonly redis?: Redis,
  ) {}

  // --- lifecycle ---------------------------------------------------------

  async request(userId: string, targetId: string, ip?: string, howMet?: HowMetInput) {
    if (userId === targetId) throw new BadRequestException('You cannot connect with yourself');
    const met = await this.howMetFields(userId, howMet);

    const target = await this.prisma.user.findUnique({
      where: { id: targetId },
      select: { id: true, accountType: true, accountState: true },
    });
    if (!target || target.accountType !== 'individual' || target.accountState !== 'active') {
      throw new NotFoundException('Person not found');
    }

    const now = new Date();
    try {
      const row = await this.prisma.$transaction(async (tx) => {
        const existing = await tx.userConnection.findFirst({
          where: {
            OR: [
              { requesterId: userId, addresseeId: targetId },
              { requesterId: targetId, addresseeId: userId },
            ],
          },
        });

        let saved: Row;
        if (!existing) {
          saved = await tx.userConnection.create({
            data: { requesterId: userId, addresseeId: targetId, ...met },
          });
        } else {
          this.assertCanRequest(existing, userId, now);
          // Re-asking after a decline or an expiry reuses the row, so the
          // pair index is never violated and the history stays in the audit.
          saved = await tx.userConnection.update({
            where: { id: existing.id },
            data: {
              requesterId: userId,
              addresseeId: targetId,
              status: 'pending',
              createdAt: now,
              updatedAt: now,
              ...met,
            },
          });
        }

        await this.audit.logAction(
          {
            actorId: userId,
            actorType: 'user',
            action: 'connection_request',
            entityType: 'user_connection',
            entityId: saved.id,
            newValue: { addresseeId: targetId, howMet: met.howMetKind },
            ipAddress: ip,
          },
          tx,
        );
        return saved;
      });

      this.notify(row.addresseeId, userId, NotificationType.CONNECTION_REQUEST, 'New connection request', row);
      await this.forget(userId, targetId);
      return { id: row.id, status: row.status };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('A request between you already exists');
      }
      throw error;
    }
  }

  async accept(userId: string, id: string) {
    const row = await this.loadParty(userId, id);
    if (row.addresseeId !== userId) throw new ForbiddenException('Only the receiver can accept');
    this.assertPending(row);

    const saved = await this.change(userId, row, 'accepted', 'connection_accept');
    this.notify(row.requesterId, userId, NotificationType.CONNECTION_ACCEPTED, 'Connection request accepted', saved);
    return { id: saved.id, status: saved.status };
  }

  async decline(userId: string, id: string) {
    const row = await this.loadParty(userId, id);
    if (row.addresseeId !== userId) throw new ForbiddenException('Only the receiver can decline');
    this.assertPending(row);

    const saved = await this.change(userId, row, 'declined', 'connection_decline');
    this.notify(row.requesterId, userId, NotificationType.CONNECTION_DECLINED, 'Connection request declined', saved);
    return { id: saved.id, status: saved.status };
  }

  async withdraw(userId: string, id: string) {
    const row = await this.loadParty(userId, id);
    if (row.requesterId !== userId) throw new ForbiddenException('Only the sender can withdraw');
    if (row.status !== 'pending') throw new ConflictException('This request is no longer pending');

    await this.prisma.$transaction(async (tx) => {
      // Only a request that is still pending can be withdrawn: an answer or a block
      // that landed after the check above wins.
      // Kept as 'withdrawn' (not deleted), so the sender waits WITHDRAW_COOLDOWN_DAYS
      // before asking the same person again.
      const { count } = await tx.userConnection.updateMany({
        where: { id, requesterId: userId, status: 'pending' },
        data: { status: 'withdrawn', updatedAt: new Date(), ...CLEARED_HOW_MET },
      });
      if (count === 0) throw new ConflictException('This request is no longer pending');
      await this.audit.logAction(
        { actorId: userId, actorType: 'user', action: 'connection_withdraw', entityType: 'user_connection', entityId: id },
        tx,
      );
    });
    await this.forget(row.requesterId, row.addresseeId);
    return { id, status: 'withdrawn' };
  }

  /**
   * How the caller stands with one person, for the Connect button:
   * none | outgoing (you asked) | incoming (they asked) | connected | blocked
   * (you blocked them). If they blocked you it reads as none, so a block is
   * never revealed. Expired and declined requests read as none or outgoing/
   * incoming only while still actionable.
   */
  async status(userId: string, targetId: string) {
    if (userId === targetId) return { state: 'self' as const };
    const row = await this.prisma.userConnection.findFirst({
      where: {
        OR: [
          { requesterId: userId, addresseeId: targetId },
          { requesterId: targetId, addresseeId: userId },
        ],
      },
    });
    return stateFor(row, userId);
  }

  /**
   * `status` for many people at once (the feed asks for every author on screen in
   * one call). One indexed read of the pairs in either direction; at most
   * MAX_STATUS_BATCH people; the caller themself reads as `self`.
   */
  async statuses(userId: string, targetIds: string[]) {
    const ids = [...new Set(targetIds)].slice(0, MAX_STATUS_BATCH);
    const others = ids.filter((id) => id !== userId);
    const rows = others.length
      ? await this.prisma.userConnection.findMany({
          where: {
            OR: [
              { requesterId: userId, addresseeId: { in: others } },
              { addresseeId: userId, requesterId: { in: others } },
            ],
          },
        })
      : [];
    const byOther = new Map(rows.map((r) => [r.requesterId === userId ? r.addresseeId : r.requesterId, r]));
    return Object.fromEntries(
      ids.map((id) => [id, id === userId ? { state: 'self' as const } : stateFor(byOther.get(id) ?? null, userId)]),
    );
  }

  // --- how do you know them? --------------------------------------------

  /**
   * The "How do you know {name}?" options shown before a request is sent.
   * Everyone gets the step, whatever their age. The receiver's education and work
   * are used only when their full profile is visible to the sender
   * (profileView, the one visibility rule); otherwise only the sender's own
   * entries are offered and nothing about the receiver is revealed.
   */
  async howMetContext(userId: string, targetId: string): Promise<HowMetContext> {
    const none: HowMetContext = { mode: 'none', options: [], recommended: null };
    if (userId === targetId) return none;
    const [me, them] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: userId }, select: { username: true } }),
      this.prisma.user.findUnique({
        where: { id: targetId },
        select: {
          accountType: true,
          accountState: true,
          visibility: true,
          visibilityAudience: true,
          visibilityPeople: true,
        },
      }),
    ]);
    if (!me || !them || them.accountType !== 'individual' || them.accountState !== 'active') {
      throw new NotFoundException('Person not found');
    }

    const [mine, theirs] = await Promise.all([this.placesOf(userId), this.placesOf(targetId)]);
    const shares = (kind: PlaceEntry['kind']) =>
      mine.some((a) => a.kind === kind && a.placeId && theirs.some((b) => b.kind === kind && b.placeId === a.placeId));
    const view = profileView(
      { visibility: them.visibility, visibilityAudience: them.visibilityAudience, visibilityPeople: them.visibilityPeople },
      // Asked before a connection request is sent, so the two are not connected.
      { username: me.username ?? '', sharesCollege: shares('college'), sharesSchool: shares('school'), sharesWork: shares('work'), connected: false },
    );
    return buildHowMet(mine, view === 'full' ? theirs : null);
  }

  /** A person's education and work, as places (bounded: at most 20 of each). */
  private async placesOf(userId: string): Promise<PlaceEntry[]> {
    const [education, employment] = await Promise.all([
      this.prisma.userEducation.findMany({
        where: { userId },
        select: { institutionId: true, institutionName: true, qualificationLevel: true, startYear: true, endYear: true },
        orderBy: [{ endYear: 'desc' }, { startYear: 'desc' }],
        take: 20,
      }),
      this.prisma.userEmployment.findMany({
        where: { userId },
        select: { organizationId: true, institutionId: true, organisationName: true, startYear: true, endYear: true },
        orderBy: [{ endYear: 'desc' }, { startYear: 'desc' }],
        take: 20,
      }),
    ]);
    return [...employment.map(workEntry), ...education.map(educationEntry)];
  }

  /**
   * Checks the sender's answer and turns it into the stored fields. A place must
   * be one of the sender's own entries, so nobody can claim a place that is not
   * on their profile; the stored name is the sender's, not the client's text.
   */
  private async howMetFields(userId: string, input: HowMetInput | undefined): Promise<HowMetFields> {
    const empty: HowMetFields = { howMetKind: null, howMetPlaceId: null, howMetPlaceName: null, howMetOther: null };
    if (!input?.kind) return empty;
    if (input.kind === 'i2hub') return { ...empty, howMetKind: 'i2hub' };
    if (input.kind === 'other') {
      const text = (input.other ?? '').trim();
      if (!text) throw new BadRequestException('Say how you know them, or pick another option');
      if (text.length > HOW_MET_OTHER_MAX) throw new BadRequestException(`Keep it under ${HOW_MET_OTHER_MAX} characters`);
      return { ...empty, howMetKind: 'other', howMetOther: text };
    }
    const mine = await this.placesOf(userId);
    const claim: PlaceEntry = { kind: input.kind, placeId: input.placeId ?? null, placeName: input.placeName ?? '', startYear: null, endYear: null };
    const entry = mine.find((p) => p.kind === input.kind && samePlace(claim, p));
    if (!entry) throw new BadRequestException('That place is not on your profile');
    return { ...empty, howMetKind: input.kind, howMetPlaceId: entry.placeId, howMetPlaceName: entry.placeName };
  }

  /**
   * Ends a connection without blocking. Only an accepted pair can be removed, by
   * either person; the other person is not told. The row is deleted, so either
   * of them may send a new request later. A block that landed first wins.
   */
  async remove(userId: string, targetId: string) {
    if (userId === targetId) throw new BadRequestException('You cannot remove yourself');
    const removed = await this.prisma.$transaction(async (tx) => {
      const row = await tx.userConnection.findFirst({
        where: {
          status: 'accepted',
          OR: [
            { requesterId: userId, addresseeId: targetId },
            { requesterId: targetId, addresseeId: userId },
          ],
        },
      });
      if (!row) throw new NotFoundException('You are not connected with this person');
      const { count } = await tx.userConnection.deleteMany({ where: { id: row.id, status: 'accepted' } });
      if (count === 0) throw new NotFoundException('You are not connected with this person');
      await this.audit.logAction(
        {
          actorId: userId,
          actorType: 'user',
          action: 'connection_remove',
          entityType: 'user_connection',
          entityId: row.id,
          oldValue: { status: 'accepted' },
          newValue: { removedId: targetId },
        },
        tx,
      );
      return { id: row.id, status: 'removed' as const };
    });
    await this.forget(userId, targetId);
    return removed;
  }

  // --- block -------------------------------------------------------------

  async block(userId: string, targetId: string) {
    if (userId === targetId) throw new BadRequestException('You cannot block yourself');
    const target = await this.prisma.user.findUnique({ where: { id: targetId }, select: { id: true } });
    if (!target) throw new NotFoundException('Person not found');

    const now = new Date();
    const blocked = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.userConnection.findFirst({
        where: {
          OR: [
            { requesterId: userId, addresseeId: targetId },
            { requesterId: targetId, addresseeId: userId },
          ],
        },
      });
      // They blocked you: say nothing that reveals it.
      if (existing?.status === 'blocked' && existing.requesterId !== userId) {
        throw new NotFoundException('Person not found');
      }
      if (existing?.status === 'blocked') return { id: existing.id, status: 'blocked' };

      const saved = existing
        ? await tx.userConnection.update({
            where: { id: existing.id },
            data: { requesterId: userId, addresseeId: targetId, status: 'blocked', updatedAt: now, ...CLEARED_HOW_MET },
          })
        : await tx.userConnection.create({
            data: { requesterId: userId, addresseeId: targetId, status: 'blocked' },
          });
      await this.audit.logAction(
        {
          actorId: userId,
          actorType: 'user',
          action: 'connection_block',
          entityType: 'user_connection',
          entityId: saved.id,
          oldValue: existing ? { status: existing.status } : undefined,
          newValue: { blockedId: targetId },
        },
        tx,
      );
      return { id: saved.id, status: 'blocked' };
    });
    await this.forget(userId, targetId);
    return blocked;
  }

  async unblock(userId: string, targetId: string) {
    const unblocked = await this.prisma.$transaction(async (tx) => {
      const row = await tx.userConnection.findFirst({
        where: { requesterId: userId, addresseeId: targetId, status: 'blocked' },
      });
      if (!row) throw new NotFoundException('You have not blocked this person');
      await tx.userConnection.delete({ where: { id: row.id } });
      await this.audit.logAction(
        {
          actorId: userId,
          actorType: 'user',
          action: 'connection_unblock',
          entityType: 'user_connection',
          entityId: row.id,
          newValue: { unblockedId: targetId },
        },
        tx,
      );
      return { id: row.id, status: 'unblocked' };
    });
    await this.forget(userId, targetId);
    return unblocked;
  }

  // --- lists (keyset paged, newest first) --------------------------------

  async list(userId: string, cursor?: string, limit = 20): Promise<Page<{ id: string; since: Date; user: Person }>> {
    const rows = await this.page(
      {
        status: 'accepted',
        OR: [{ requesterId: userId }, { addresseeId: userId }],
      },
      cursor,
      limit,
    );
    const people = await this.people(
      rows.items.map((r) => (r.requesterId === userId ? r.addresseeId : r.requesterId)),
    );
    return {
      nextCursor: rows.nextCursor,
      items: rows.items.flatMap((r) => {
        const user = people.get(r.requesterId === userId ? r.addresseeId : r.requesterId);
        return user ? [{ id: r.id, since: r.updatedAt, user }] : [];
      }),
    };
  }

  /**
   * The Connections tab: the caller's connections with the places they share
   * (connection-groups.query.ts), filtered by category or group, searched and
   * sorted, keyset paged. Who is connected and how is unchanged; this only reads.
   */
  async connectionsView(
    userId: string,
    options: Omit<ConnectionListOptions, 'limit'> & { limit?: number },
  ): Promise<Page<{ id: string; since: Date; user: Person; shared: SharedPlace[] }>> {
    const limit = Math.min(Math.max(options.limit ?? 20, 1), MAX_PAGE);
    const page = await connectionPage(this.prisma, userId, { ...options, limit });
    const people = await this.people(page.items.map((r) => r.userId));
    return {
      nextCursor: page.nextCursor,
      items: page.items.flatMap((r) => {
        const user = people.get(r.userId);
        return user ? [{ id: r.connectionId, since: r.since, user, shared: r.shared }] : [];
      }),
    };
  }

  /** Counts for the Connections tab: every connection once, per category and per shared group. */
  connectionsSummary(userId: string, q?: string): Promise<ConnectionSummary> {
    return connectionSummary(this.prisma, userId, q);
  }

  /** The people the caller has blocked, newest first (keyset paged), so they can be unblocked. */
  async blocked(userId: string, cursor?: string, limit = 20): Promise<Page<{ id: string; since: Date; user: Person }>> {
    const rows = await this.page({ status: 'blocked', requesterId: userId }, cursor, limit);
    const people = await this.people(rows.items.map((r) => r.addresseeId));
    return {
      nextCursor: rows.nextCursor,
      items: rows.items.flatMap((r) => {
        const user = people.get(r.addresseeId);
        return user ? [{ id: r.id, since: r.updatedAt, user }] : [];
      }),
    };
  }

  /**
   * "People you may know" (Sprint 6): up to 10, best first, kept for 10 minutes.
   *
   * Suggestions profile people, so they are for adults only, in both directions:
   * a viewer whose date of birth is unknown or under 18 gets none, and is never
   * suggested to others. The reason says which, so the screen can ask for the
   * date of birth. Everyone suggested is a public, adult, active individual who
   * has not switched suggestions off and has no relationship row with the viewer.
   */
  async suggestions(userId: string, limit = 10) {
    const take = Math.min(Math.max(limit, 1), 10);
    const me = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { accountType: true, accountState: true },
    });
    if (!me || me.accountType !== 'individual' || me.accountState !== 'active') {
      return { items: [] as { user: Person; reasons: string[] }[], reason: 'unavailable' as const };
    }

    const key = `suggestions:${userId}`;
    let candidates: SuggestionCandidate[] | null = null;
    try {
      const cached = this.redis ? await this.redis.get(key) : null;
      if (cached) candidates = JSON.parse(cached) as SuggestionCandidate[];
    } catch {
      candidates = null; // a cache problem only means recomputing
    }
    if (!candidates) {
      candidates = await findSuggestions(this.prisma, userId, 10);
      try {
        await this.redis?.set(key, JSON.stringify(candidates), 'EX', SUGGESTIONS_TTL_SECONDS);
      } catch {
        /* the cache is optional */
      }
    }

    const people = await this.people(candidates.slice(0, take).map((c) => c.id));
    return {
      items: candidates.slice(0, take).flatMap((c) => {
        const user = people.get(c.id);
        return user ? [{ user, reasons: c.reasons as string[] }] : [];
      }),
    };
  }

  async pending(
    userId: string,
    direction: 'incoming' | 'outgoing' = 'incoming',
    cursor?: string,
    limit = 20,
  ): Promise<Page<{ id: string; requestedAt: Date; user: Person; howMet: HowMetForReceiver | null }>> {
    const incoming = direction === 'incoming';
    const rows = await this.page(
      {
        status: 'pending',
        createdAt: { gte: new Date(Date.now() - PENDING_TTL_DAYS * DAY_MS) },
        ...(incoming ? { addresseeId: userId } : { requesterId: userId }),
      },
      cursor,
      limit,
    );
    const people = await this.people(rows.items.map((r) => (incoming ? r.requesterId : r.addresseeId)));
    // The receiver's own places, to say whether a claimed place is on their profile.
    // Read once per page, and only when some request on it names a place.
    const needsCheck = incoming && rows.items.some((r) => r.howMetPlaceName);
    const myPlaces = needsCheck ? await this.placesOf(userId) : [];
    return {
      nextCursor: rows.nextCursor,
      items: rows.items.flatMap((r) => {
        const user = people.get(incoming ? r.requesterId : r.addresseeId);
        if (!user) return [];
        const met = howMetForReceiver(r, myPlaces);
        // The sender sees their own answer, never the check against the receiver's profile.
        const howMet = met && !incoming ? { ...met, check: null } : met;
        return [{ id: r.id, requestedAt: r.createdAt, user, howMet }];
      }),
    };
  }

  // --- helpers -----------------------------------------------------------

  /** Drops the cached suggestions of both people when anything between them changes. */
  private async forget(...userIds: string[]): Promise<void> {
    try {
      if (this.redis) await this.redis.del(...userIds.map((id) => `suggestions:${id}`));
    } catch (error) {
      this.logger.warn(`suggestions.forget.failed ${error instanceof Error ? error.message : 'unknown'}`);
    }
  }

  private assertCanRequest(existing: Row, userId: string, now: Date): void {
    const mine = existing.requesterId === userId;
    if (existing.status === 'blocked') {
      // If they blocked you, nothing may reveal it.
      if (!mine) throw new NotFoundException('Person not found');
      throw new ConflictException('Unblock this person before connecting');
    }
    if (existing.status === 'accepted') throw new ConflictException('You are already connected');
    if (existing.status === 'pending') {
      const expired = now.getTime() - existing.createdAt.getTime() > PENDING_TTL_DAYS * DAY_MS;
      if (expired) return;
      throw new ConflictException(mine ? 'Request already sent' : 'This person already sent you a request');
    }
    const until = retryAfter(existing, userId);
    if (until && until.getTime() > now.getTime()) {
      throw new ConflictException(
        existing.status === 'withdrawn'
          ? `You withdrew your request recently. You can send a new one after ${until.toISOString().slice(0, 10)}.`
          : 'This request was declined recently',
      );
    }
  }

  private assertPending(row: Row): void {
    if (row.status !== 'pending') throw new ConflictException('This request is no longer pending');
    if (Date.now() - row.createdAt.getTime() > PENDING_TTL_DAYS * DAY_MS) {
      throw new ConflictException('This request has expired');
    }
  }

  /** 404 when missing, 403 when the caller is not one of the two people. */
  private async loadParty(userId: string, id: string): Promise<Row> {
    const row = await this.prisma.userConnection.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Connection not found');
    if (row.requesterId !== userId && row.addresseeId !== userId) {
      throw new ForbiddenException('Not your connection');
    }
    return row;
  }

  private async change(userId: string, row: Row, status: 'accepted' | 'declined', action: AuditActionKind) {
    const done = await this.prisma.$transaction(async (tx) => {
      // The status is checked again in the write itself: a block, a withdrawal or the
      // other answer may have landed since the row was read, and must not be overwritten
      // (a late Accept would otherwise turn a block into a connection).
      const { count } = await tx.userConnection.updateMany({
        where: { id: row.id, status: 'pending' },
        // The "how do you know them?" answer is only for deciding: gone once decided.
        data: { status, updatedAt: new Date(), ...CLEARED_HOW_MET },
      });
      if (count === 0) throw new ConflictException('This request is no longer pending');
      const saved = await tx.userConnection.findUniqueOrThrow({ where: { id: row.id } });
      await this.audit.logAction(
        {
          actorId: userId,
          actorType: 'user',
          action,
          entityType: 'user_connection',
          entityId: row.id,
          oldValue: { status: row.status },
          newValue: { status },
        },
        tx,
      );
      return saved;
    });
    await this.forget(row.requesterId, row.addresseeId);
    return done;
  }

  private async page(where: Prisma.UserConnectionWhereInput, cursor: string | undefined, limit: number) {
    const take = Math.min(Math.max(limit, 1), MAX_PAGE);
    const after = cursor ? decodeCursor(cursor) : null;
    const rows = await this.prisma.userConnection.findMany({
      where: {
        AND: [
          where,
          ...(after
            ? [
                {
                  OR: [
                    { updatedAt: { lt: after.at } },
                    { updatedAt: after.at, id: { lt: after.id } },
                  ],
                },
              ]
            : []),
        ],
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: take + 1,
    });
    const items = rows.slice(0, take);
    const last = items[items.length - 1];
    return {
      items,
      nextCursor: rows.length > take && last ? encodeCursor(last.updatedAt, last.id) : null,
    };
  }

  private async people(ids: string[]): Promise<Map<string, Person>> {
    if (ids.length === 0) return new Map();
    const users = await this.prisma.user.findMany({ where: { id: { in: ids } }, select: PERSON_SELECT });
    return new Map(users.map(({ verificationBadge, ...u }) => [u.id, { ...u, verified: verificationBadge }]));
  }

  /** Fire and forget: a failed notification never undoes the connection. */
  private notify(userId: string, actorId: string, type: string, title: string, row: Row): void {
    if (!this.notifications) return;
    const notifications = this.notifications;
    void Promise.resolve()
      .then(() =>
        notifications.write({
          userId,
          type,
          title,
          actorId,
          entityType: 'user',
          entityId: actorId,
          // The attempt's start time keeps a later re-request a new event.
          eventId: notifications.eventIdFor(type, row.id, String(row.createdAt.getTime()), String(row.updatedAt.getTime())),
        }),
      )
      .catch((error: unknown) =>
        this.logger.warn(`notification.connection.failed ${error instanceof Error ? error.message : 'unknown'}`),
      );
  }
}
