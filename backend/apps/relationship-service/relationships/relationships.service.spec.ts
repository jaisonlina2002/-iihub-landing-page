/// <reference types="jest" />

import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { jest } from '@jest/globals';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { AuditService } from '../../../libs/audit/audit.service';
import { NotificationType } from '../../notification-service/notifications/notification-types';
import { NotificationsService } from '../../notification-service/notifications/notifications.service';
import { PrismaModule } from '../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { OrgFollowService } from './org-follow.service';
import { PENDING_TTL_DAYS, RelationshipsService } from './relationships.service';

const databaseUrl = process.env.DATABASE_URL;
const isCi =
  process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true' || process.env.VERCEL === '1';

if (!databaseUrl && isCi) {
  throw new Error('relationships tests require DATABASE_URL; skipping them in CI would hide the rules.');
}
const describeDb = databaseUrl ? describe : describe.skip;

const DAY = 86_400_000;
const settle = () => new Promise((resolve) => setImmediate(resolve));

/**
 * Connections and follows run on the real constraints: the pair index, the
 * no-self CHECK and the audit trigger are part of the rules. Every test makes
 * its own people, so nothing is shared. (audit_log is append-only, so the
 * people and their rows stay in the test database.)
 */
describeDb('Connections and follows (Sprint 6)', () => {
  let module: TestingModule;
  let prisma: PrismaService;
  let service: RelationshipsService;
  let follows: OrgFollowService;
  const write = jest.fn(async (_input: Record<string, unknown>) => null);

  const person = async (accountType = 'individual') => {
    const tag = randomUUID().slice(0, 8);
    return (
      await prisma.user.create({
        data: {
          fullName: `Net ${tag}`,
          firstName: 'Net',
          lastName: tag,
          username: `net${tag}`,
          email: `net-${tag}@iihub.test`,
          consentAt: new Date(),
          accountState: 'active',
          accountType,
        },
      })
    ).id;
  };

  const audits = (actorId: string, action: string) =>
    prisma.auditLog.count({ where: { actorId, action } });

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [PrismaModule],
      providers: [
        RelationshipsService,
        OrgFollowService,
        AuditService,
        {
          provide: NotificationsService,
          useValue: { write, eventIdFor: (...parts: string[]) => parts.join('|') },
        },
      ],
    }).compile();
    prisma = module.get(PrismaService);
    service = module.get(RelationshipsService);
    follows = module.get(OrgFollowService);
  });

  afterAll(async () => {
    await module.close();
  });

  beforeEach(() => write.mockClear());

  // The Sprint 6 sheet maps TC_NOTIF_005 (accept and decline), TC_NOTIF_006
  // (block), TC_NOTIF_007 (duplicate), TC_NOTIF_008 (self) and TC_NOTIF_010
  // (the rate limit) to these tests, so they carry the ids in their names.

  describe('request', () => {
    it('creates a pending request, audits it, and tells the receiver once', async () => {
      const [a, b] = [await person(), await person()];
      const result = await service.request(a, b);
      await settle();

      expect(result.status).toBe('pending');
      expect(await audits(a, 'connection_request')).toBe(1);
      expect(write).toHaveBeenCalledTimes(1);
      expect(write).toHaveBeenCalledWith(
        expect.objectContaining({ userId: b, actorId: a, type: NotificationType.CONNECTION_REQUEST }),
      );
    });

    it('TC_NOTIF_007 and TC_NOTIF_008: refuses yourself (400), an unknown person or an organisation (404), and a repeat (409)', async () => {
      const [a, b, org] = [await person(), await person(), await person('organization')];
      await expect(service.request(a, a)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.request(a, randomUUID())).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.request(a, org)).rejects.toBeInstanceOf(NotFoundException);

      await service.request(a, b);
      await expect(service.request(a, b)).rejects.toBeInstanceOf(ConflictException);
      // They already asked you: accept that one instead of making a second row.
      await expect(service.request(b, a)).rejects.toBeInstanceOf(ConflictException);
    });

    it('TC_NOTIF_010: lets only one of two simultaneous requests win', async () => {
      const [a, b] = [await person(), await person()];
      const results = await Promise.allSettled([service.request(a, b), service.request(b, a)]);

      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      const rows = await prisma.userConnection.count({
        where: { OR: [{ requesterId: a, addresseeId: b }, { requesterId: b, addresseeId: a }] },
      });
      expect(rows).toBe(1);
    });

    it('TC_NOTIF_010: lets an expired request be sent again', async () => {
      const [a, b] = [await person(), await person()];
      const { id } = await service.request(a, b);
      const old = new Date(Date.now() - (PENDING_TTL_DAYS + 1) * DAY);
      await prisma.userConnection.update({ where: { id }, data: { createdAt: old, updatedAt: old } });

      await expect(service.accept(b, id)).rejects.toBeInstanceOf(ConflictException);
      await expect(service.request(a, b)).resolves.toMatchObject({ id, status: 'pending' });
    });
  });

  describe('accept, decline, withdraw', () => {
    it('TC_NOTIF_005: lets the receiver accept; the sender is told; others are refused', async () => {
      const [a, b, c] = [await person(), await person(), await person()];
      const { id } = await service.request(a, b);
      write.mockClear();

      await expect(service.accept(a, id)).rejects.toBeInstanceOf(ForbiddenException);
      await expect(service.accept(c, id)).rejects.toBeInstanceOf(ForbiddenException);
      await expect(service.accept(b, randomUUID())).rejects.toBeInstanceOf(NotFoundException);

      await expect(service.accept(b, id)).resolves.toMatchObject({ status: 'accepted' });
      await settle();
      expect(await audits(b, 'connection_accept')).toBe(1);
      expect(write).toHaveBeenCalledWith(
        expect.objectContaining({ userId: a, actorId: b, type: NotificationType.CONNECTION_ACCEPTED }),
      );
      await expect(service.accept(b, id)).rejects.toBeInstanceOf(ConflictException);
      await expect(service.request(a, b)).rejects.toBeInstanceOf(ConflictException);
    });

    it('TC_NOTIF_005: declines: the sender waits out the cooldown, the decliner may ask instead', async () => {
      const [a, b] = [await person(), await person()];
      const { id } = await service.request(a, b);
      await service.decline(b, id);
      await settle();
      expect(write).toHaveBeenCalledWith(
        expect.objectContaining({ userId: a, type: NotificationType.CONNECTION_DECLINED }),
      );

      await expect(service.request(a, b)).rejects.toBeInstanceOf(ConflictException);
      await expect(service.request(b, a)).resolves.toMatchObject({ id, status: 'pending' });
    });

    it('lets only the sender withdraw, then holds the sender back for 7 days (the other person may still ask)', async () => {
      const [a, b] = [await person(), await person()];
      const { id } = await service.request(a, b);

      await expect(service.withdraw(b, id)).rejects.toBeInstanceOf(ForbiddenException);
      await expect(service.withdraw(a, id)).resolves.toMatchObject({ status: 'withdrawn' });
      expect((await prisma.userConnection.findUniqueOrThrow({ where: { id } })).status).toBe('withdrawn');
      expect(await audits(a, 'connection_withdraw')).toBe(1);

      // The sender: refused, and the status says when they may ask again.
      await expect(service.request(a, b)).rejects.toThrow(/You withdrew your request recently/);
      const held = await service.status(a, b);
      expect(held.state).toBe('none');
      expect(new Date((held as { retryAfter: string }).retryAfter).getTime()).toBeGreaterThan(Date.now() + 6 * 86_400_000);
      // The other person sees nothing of it, and may ask.
      expect(await service.status(b, a)).toEqual({ state: 'none' });
      await expect(service.request(b, a)).resolves.toMatchObject({ status: 'pending' });
    });

    it('lets the sender ask again once 7 days have passed', async () => {
      const [a, b] = [await person(), await person()];
      const { id } = await service.request(a, b);
      await service.withdraw(a, id);
      await prisma.userConnection.update({ where: { id }, data: { updatedAt: new Date(Date.now() - 8 * 86_400_000) } });
      await expect(service.request(a, b)).resolves.toMatchObject({ id, status: 'pending' });
    });

    it('keeps the connection when the notification cannot be written', async () => {
      const [a, b] = [await person(), await person()];
      write.mockRejectedValueOnce(new Error('redis down'));
      await expect(service.request(a, b)).resolves.toMatchObject({ status: 'pending' });
      await settle();
    });
  });

  describe('how do you know them?', () => {
    it('keeps the answer for the receiver while the request is open, and clears it once answered', async () => {
      const [a, b] = [await person(), await person()];
      const { id } = await service.request(a, b, undefined, { kind: 'other', other: 'Met at Smart India Hackathon' });

      const incoming = await service.pending(b, 'incoming');
      expect(incoming.items[0]?.howMet).toMatchObject({ kind: 'other', other: 'Met at Smart India Hackathon', check: null });
      const outgoing = await service.pending(a, 'outgoing');
      expect(outgoing.items[0]?.howMet).toMatchObject({ kind: 'other', check: null });

      await service.accept(b, id);
      const row = await prisma.userConnection.findUniqueOrThrow({ where: { id } });
      expect(row).toMatchObject({ howMetKind: null, howMetOther: null, howMetPlaceName: null, howMetPlaceId: null });
    });

    it('refuses a place that is not on the sender’s own profile, and an empty "Other"', async () => {
      const [a, b] = [await person(), await person()];
      await expect(
        service.request(a, b, undefined, { kind: 'work', placeId: null, placeName: 'A company I never added' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.request(a, b, undefined, { kind: 'other', other: '   ' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.request(a, b, undefined, { kind: 'i2hub' })).resolves.toMatchObject({ status: 'pending' });
    });
  });

  describe('remove connection', () => {
    it('lets either person end a connection without telling the other, and lets them connect again', async () => {
      const [a, b] = [await person(), await person()];
      const { id } = await service.request(a, b);
      await service.accept(b, id);
      await settle();
      write.mockClear();

      await expect(service.remove(b, a)).resolves.toMatchObject({ status: 'removed' });
      expect(await audits(b, 'connection_remove')).toBe(1);
      expect((await service.list(a)).items).toHaveLength(0);
      expect((await service.list(b)).items).toHaveLength(0);
      expect(await service.status(a, b)).toMatchObject({ state: 'none' });
      await settle();
      expect(write).not.toHaveBeenCalled();

      // No cooldown after a removal: either of them can ask again.
      await expect(service.request(a, b)).resolves.toMatchObject({ status: 'pending' });
    });

    it('refuses when not connected, for a pending request, a block or yourself', async () => {
      const [a, b, c] = [await person(), await person(), await person()];
      await expect(service.remove(a, b)).rejects.toBeInstanceOf(NotFoundException);
      await service.request(a, b);
      await expect(service.remove(a, b)).rejects.toBeInstanceOf(NotFoundException);
      await service.block(a, c);
      await expect(service.remove(a, c)).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.remove(a, a)).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('block', () => {
    it('TC_NOTIF_006: turns a connection into a block, hides it from the blocked person, and unblocks', async () => {
      const [a, b] = [await person(), await person()];
      const { id } = await service.request(a, b);
      await service.accept(b, id);

      await expect(service.block(a, b)).resolves.toMatchObject({ status: 'blocked' });
      expect(await audits(a, 'connection_block')).toBe(1);

      // The blocked person learns nothing; the blocker is told to unblock first.
      await expect(service.request(b, a)).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.block(b, a)).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.request(a, b)).rejects.toBeInstanceOf(ConflictException);
      expect((await service.list(a)).items).toHaveLength(0);

      await expect(service.unblock(b, a)).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.unblock(a, b)).resolves.toMatchObject({ status: 'unblocked' });
      expect(await audits(a, 'connection_unblock')).toBe(1);
      await expect(service.request(b, a)).resolves.toMatchObject({ status: 'pending' });
    });

    it('refuses to block yourself', async () => {
      const a = await person();
      await expect(service.block(a, a)).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('lists', () => {
    it('pages connections with a cursor and no overlap', async () => {
      const me = await person();
      const others = [await person(), await person(), await person()];
      for (const other of others) {
        const { id } = await service.request(other, me);
        await service.accept(me, id);
      }

      const first = await service.list(me, undefined, 2);
      expect(first.items).toHaveLength(2);
      expect(first.nextCursor).not.toBeNull();
      const second = await service.list(me, first.nextCursor ?? undefined, 2);
      expect(second.items).toHaveLength(1);
      expect(second.nextCursor).toBeNull();

      const seen = [...first.items, ...second.items].map((i) => i.user.id).sort();
      expect(seen).toEqual([...others].sort());
      await expect(service.list(me, 'not-a-cursor')).rejects.toBeInstanceOf(BadRequestException);
    });

    it('lists incoming and outgoing pending requests separately', async () => {
      const [me, x, y] = [await person(), await person(), await person()];
      await service.request(x, me);
      await service.request(me, y);

      expect((await service.pending(me, 'incoming')).items.map((i) => i.user.id)).toEqual([x]);
      expect((await service.pending(me, 'outgoing')).items.map((i) => i.user.id)).toEqual([y]);
    });
  });

  describe('status', () => {
    it('reads where the caller stands for the Connect button, and hides a block by them', async () => {
      const [a, b] = [await person(), await person()];
      expect(await service.status(a, a)).toEqual({ state: 'self' });
      expect(await service.status(a, b)).toEqual({ state: 'none' });

      const { id } = await service.request(a, b);
      expect(await service.status(a, b)).toEqual({ state: 'outgoing', id });
      expect(await service.status(b, a)).toEqual({ state: 'incoming', id });

      await service.accept(b, id);
      expect(await service.status(a, b)).toEqual({ state: 'connected', id });

      await service.block(b, a);
      expect((await service.status(b, a)).state).toBe('blocked');
      expect(await service.status(a, b)).toEqual({ state: 'none' });
    });
  });

  describe('organisation follow', () => {
    const org = async (status = 'approved') =>
      (
        await prisma.organization.create({
          data: {
            legalName: `Org ${randomUUID().slice(0, 6)}`,
            domain: `${randomUUID().slice(0, 8)}.example.test`,
            orgType: 'startup',
            status,
          },
        })
      ).id;

    it('follows once, audits once, lists, and unfollows', async () => {
      const [a, o] = [await person(), await org()];

      await expect(follows.follow(a, o)).resolves.toMatchObject({ following: true, changed: true });
      await expect(follows.follow(a, o)).resolves.toMatchObject({ following: true, changed: false });
      expect(await audits(a, 'org_follow')).toBe(1);

      const list = await follows.following(a);
      expect(list.items.map((i) => i.org.id)).toEqual([o]);

      await expect(follows.unfollow(a, o)).resolves.toMatchObject({ following: false, changed: true });
      await expect(follows.unfollow(a, o)).resolves.toMatchObject({ changed: false });
      expect(await audits(a, 'org_unfollow')).toBe(1);
    });

    it('refuses an unapproved or unknown organisation, and organisation accounts', async () => {
      const [a, orgAccount] = [await person(), await person('organization')];
      await expect(follows.follow(a, await org('pending_approval'))).rejects.toBeInstanceOf(NotFoundException);
      await expect(follows.follow(a, randomUUID())).rejects.toBeInstanceOf(NotFoundException);
      await expect(follows.follow(orgAccount, await org())).rejects.toBeInstanceOf(ForbiddenException);
    });
  });
});
