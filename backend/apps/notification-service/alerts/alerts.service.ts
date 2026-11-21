import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';

import { AuditService } from '../../../libs/audit/audit.service';
import { Prisma } from '../../../libs/database/generated/prisma/client';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { alertHistory } from './alerts.history';
import { type AlertConditions, anchorsFor, cityOf, parseConditions } from './alert-conditions';
import { parseAlertText } from './alert-parser';
import type { CreateAlertDto, UpdateAlertDto } from './dto/alert.dto';

/** Alerts a person can have in total (S6-A). Each one is in the bell; email is optional on any of them. */
export const MAX_ALERTS = 5;
/** Every alert may also use the email digest, so this is the same as the total. */
export const MAX_EMAIL_ALERTS = MAX_ALERTS;
/**
 * The limit before S6-A. People who made more alerts then keep them (they still
 * work and can be switched off, renamed or removed); they just cannot add a new
 * one until they are under MAX_ALERTS. Lists read up to this many so none is hidden.
 */
export const LEGACY_MAX_ALERTS = 10;

/** What a person sees when they are at, or over, the limit. */
export function alertLimitMessage(total: number): string {
  if (total > MAX_ALERTS) {
    const remove = total - MAX_ALERTS + 1;
    return `You have ${total} alerts from before the limit changed to ${MAX_ALERTS}. They keep working; remove ${remove} to add a new one.`;
  }
  return `You can have up to ${MAX_ALERTS} alerts. Remove one to add another.`;
}

interface Row {
  id: string;
  name: string;
  enabled: boolean;
  bell: boolean;
  email: boolean;
  conditions: Prisma.JsonValue;
  originalQuery: string | null;
  createdAt: Date;
}

const view = (r: Row) => ({
  id: r.id,
  name: r.name,
  enabled: r.enabled,
  bell: r.bell,
  email: r.email,
  conditions: r.conditions as unknown as AlertConditions,
  originalQuery: r.originalQuery,
  createdAt: r.createdAt,
});

/** Every match is available in the person's notifications; email is only an extra. There is no email-only alert. */
function assertInApp(bell: boolean | undefined) {
  if (bell === false) {
    throw new BadRequestException('Alerts always appear in your notifications. You can choose whether to also get them by email.');
  }
}

/** A person's own custom alerts: build, list, switch, change and remove them. */
@Injectable()
export class AlertsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(userId: string) {
    const rows = await this.prisma.notificationRule.findMany({
      where: { userId, deletedAt: null },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: LEGACY_MAX_ALERTS, // a person can never hold more than this (alerts made before S6-A included)
    });
    // How many posts each alert has matched, and when it last did (one grouped read for all of them).
    const stats = rows.length
      ? await this.prisma.alertMatch.groupBy({
          by: ['ruleId'],
          where: { ruleId: { in: rows.map((r) => r.id) } },
          _count: { _all: true },
          _max: { matchedAt: true },
        })
      : [];
    const statOf = new Map(stats.map((g) => [g.ruleId, g]));
    const items = rows.map((r) => ({
      ...view(r),
      matchCount: statOf.get(r.id)?._count._all ?? 0,
      lastMatchedAt: statOf.get(r.id)?._max.matchedAt ?? null,
    }));

    // The names behind the school and organisation ids, so the screen can say them in words.
    const schoolIds = new Set<string>();
    const orgIds = new Set<string>();
    for (const item of items) {
      item.conditions.school?.ids?.forEach((id) => schoolIds.add(id));
      item.conditions.org?.ids?.forEach((id) => orgIds.add(id));
    }
    const [schools, orgs] = await Promise.all([
      schoolIds.size
        ? this.prisma.institution.findMany({ where: { institutionId: { in: [...schoolIds] } }, select: { institutionId: true, name: true } })
        : Promise.resolve([]),
      orgIds.size
        ? this.prisma.organization.findMany({ where: { id: { in: [...orgIds] } }, select: { id: true, legalName: true } })
        : Promise.resolve([]),
    ]);

    return {
      items,
      limits: { alerts: MAX_ALERTS, email: MAX_EMAIL_ALERTS },
      labels: {
        school: Object.fromEntries(schools.map((r) => [r.institutionId, r.name])),
        org: Object.fromEntries(orgs.map((r) => [r.id, r.legalName])),
      },
    };
  }

  /** Reads a sentence into proposed conditions. Saves nothing. */
  parse(text: string) {
    return parseAlertText(text);
  }

  /** Posts that matched the person's alerts (all, or one alert's), newest first. */
  history(userId: string, opts: { ruleId?: string; cursor?: string; limit?: number }) {
    return alertHistory(this.prisma, userId, opts);
  }

  async create(userId: string, dto: CreateAlertDto) {
    const conditions = await this.resolve(userId, parseConditions(dto.conditions));
    assertInApp(dto.bell);
    const bell = true;
    const email = dto.email ?? false;

    return this.prisma.$transaction(async (tx) => {
      // Counted inside the transaction, and the person's row is locked first, so
      // two requests at once cannot both slip past the limit.
      await tx.$queryRaw`SELECT user_id FROM users WHERE user_id = ${userId}::uuid FOR UPDATE`;
      const [total, withEmail] = await Promise.all([
        tx.notificationRule.count({ where: { userId, deletedAt: null } }),
        tx.notificationRule.count({ where: { userId, email: true, deletedAt: null } }),
      ]);
      // Over the limit only through alerts made before S6-A: those keep working, but no new one is added.
      if (total >= MAX_ALERTS) throw new ConflictException(alertLimitMessage(total));
      if (email && withEmail >= MAX_EMAIL_ALERTS) {
        throw new ConflictException(`Up to ${MAX_EMAIL_ALERTS} alerts can use the email digest.`);
      }

      const row = await tx.notificationRule.create({
        data: {
          userId,
          name: dto.name.trim(),
          bell,
          email,
          conditions: conditions as unknown as Prisma.InputJsonValue,
          originalQuery: dto.originalQuery?.trim() || null,
        },
      });
      await this.writeAnchors(tx, row.id, conditions);
      await this.audit.logAction(
        { actorId: userId, actorType: 'user', action: 'alert_create', entityType: 'notification_rule', entityId: row.id, newValue: { name: row.name, conditions } },
        tx,
      );
      return view(row);
    });
  }

  async update(userId: string, id: string, dto: UpdateAlertDto) {
    const existing = await this.prisma.notificationRule.findFirst({ where: { id, userId, deletedAt: null } });
    if (!existing) throw new NotFoundException('Alert not found');

    const conditions = dto.conditions ? await this.resolve(userId, parseConditions(dto.conditions)) : null;
    assertInApp(dto.bell);
    const bell = true;
    const email = dto.email ?? existing.email;

    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT user_id FROM users WHERE user_id = ${userId}::uuid FOR UPDATE`;
      if (email && !existing.email) {
        const withEmail = await tx.notificationRule.count({ where: { userId, email: true, deletedAt: null } });
        if (withEmail >= MAX_EMAIL_ALERTS) {
          throw new ConflictException(`Up to ${MAX_EMAIL_ALERTS} alerts can use the email digest.`);
        }
      }
      const row = await tx.notificationRule.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.enabled !== undefined ? { enabled: dto.enabled } : {}),
          ...(dto.originalQuery !== undefined ? { originalQuery: dto.originalQuery.trim() || null } : {}),
          bell,
          email,
          ...(conditions ? { conditions: conditions as unknown as Prisma.InputJsonValue } : {}),
        },
      });
      if (conditions) {
        await tx.notificationRuleAnchor.deleteMany({ where: { ruleId: id } });
        await this.writeAnchors(tx, id, conditions);
      }
      await this.audit.logAction(
        { actorId: userId, actorType: 'user', action: 'alert_update', entityType: 'notification_rule', entityId: id, newValue: { name: row.name, enabled: row.enabled, bell, email } },
        tx,
      );
      return view(row);
    });
  }

  /** Archives an alert (B.2): keeps match history; removes anchors so it never matches again. */
  async remove(userId: string, id: string) {
    const removed = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.notificationRule.updateMany({ where: { id, userId, deletedAt: null }, data: { deletedAt: new Date(), enabled: false } });
      if (count > 0) {
        await tx.notificationRuleAnchor.deleteMany({ where: { ruleId: id } });
        await this.audit.logAction(
          { actorId: userId, actorType: 'user', action: 'alert_delete', entityType: 'notification_rule', entityId: id, newValue: { archived: true } },
          tx,
        );
      }
      return count > 0;
    });
    if (!removed) throw new NotFoundException('Alert not found');
    return { id, removed: true, archived: true };
  }

  /** Picker for the builder: approved institutions or organisations by name, 8 at most. */
  async lookup(kind: string, q: string) {
    const name = { contains: q.trim(), mode: 'insensitive' as const };
    if (kind === 'school') {
      const rows = await this.prisma.institution.findMany({
        where: { name, status: 'approved', deletedAt: null },
        select: { institutionId: true, name: true, city: true },
        orderBy: { name: 'asc' },
        take: 8,
      });
      return { items: rows.map((r) => ({ id: r.institutionId, name: r.name, city: r.city })) };
    }
    if (kind === 'org') {
      const rows = await this.prisma.organization.findMany({
        where: { legalName: name, status: 'approved', deletedAt: null },
        select: { id: true, legalName: true, city: true },
        orderBy: { legalName: 'asc' },
        take: 8,
      });
      return { items: rows.map((r) => ({ id: r.id, name: r.legalName, city: r.city })) };
    }
    throw new BadRequestException('kind must be "school" or "org"');
  }

  /** "My school" and "my city" become the person's own, current values, so the rule can be looked up. */
  private async resolve(userId: string, c: AlertConditions): Promise<AlertConditions> {
    if (!c.school?.me && !c.city?.me) return c;
    const me = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { institutionId: true, location: true, educations: { select: { institutionId: true } } },
    });
    const out: AlertConditions = { ...c };

    if (c.school?.me) {
      const mine = new Set<string>();
      if (me?.institutionId) mine.add(me.institutionId.toLowerCase());
      for (const e of me?.educations ?? []) if (e.institutionId) mine.add(e.institutionId.toLowerCase());
      if (mine.size === 0) throw new UnprocessableEntityException('Add your school to your profile to use "my school".');
      out.school = { me: true, ids: [...new Set([...(c.school.ids ?? []), ...mine])].slice(0, 10) };
    }
    if (c.city?.me) {
      const mine = cityOf(me?.location);
      if (!mine) throw new UnprocessableEntityException('Add your location to your profile to use "my city".');
      out.city = { me: true, names: [...new Set([...(c.city.names ?? []), mine])].slice(0, 10) };
    }
    return out;
  }

  private async writeAnchors(tx: Prisma.TransactionClient, ruleId: string, c: AlertConditions) {
    const anchors = anchorsFor(c);
    if (anchors.length === 0) throw new BadRequestException('Add at least one condition');
    await tx.notificationRuleAnchor.createMany({
      data: anchors.map((a) => ({ ruleId, facet: a.facet, value: a.value })),
      skipDuplicates: true,
    });
  }
}
