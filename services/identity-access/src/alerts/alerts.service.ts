import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';

import { AuditService } from '../audit/audit.service';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { type AlertConditions, anchorsFor, cityOf, parseConditions } from './alert-conditions';
import type { CreateAlertDto, UpdateAlertDto } from './dto/alert.dto';

/** Alerts that show in the bell, per person. */
export const MAX_ALERTS = 10;
/** Alerts that also go into the email digest, per person. */
export const MAX_EMAIL_ALERTS = 5;

interface Row {
  id: string;
  name: string;
  enabled: boolean;
  bell: boolean;
  email: boolean;
  conditions: Prisma.JsonValue;
  createdAt: Date;
}

const view = (r: Row) => ({
  id: r.id,
  name: r.name,
  enabled: r.enabled,
  bell: r.bell,
  email: r.email,
  conditions: r.conditions as unknown as AlertConditions,
  createdAt: r.createdAt,
});

/** A person's own custom alerts: build, list, switch, change and remove them. */
@Injectable()
export class AlertsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(userId: string) {
    const rows = await this.prisma.notificationRule.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: MAX_ALERTS + MAX_EMAIL_ALERTS, // a person can never hold more than this
    });
    return { items: rows.map(view), limits: { alerts: MAX_ALERTS, email: MAX_EMAIL_ALERTS } };
  }

  async create(userId: string, dto: CreateAlertDto) {
    const conditions = await this.resolve(userId, parseConditions(dto.conditions));
    const bell = dto.bell ?? true;
    const email = dto.email ?? false;
    if (!bell && !email) throw new BadRequestException('Choose the bell, the email digest, or both');

    return this.prisma.$transaction(async (tx) => {
      // Counted inside the transaction, and the person's row is locked first, so
      // two requests at once cannot both slip past the limit.
      await tx.$queryRaw`SELECT user_id FROM users WHERE user_id = ${userId}::uuid FOR UPDATE`;
      const [total, withEmail] = await Promise.all([
        tx.notificationRule.count({ where: { userId } }),
        tx.notificationRule.count({ where: { userId, email: true } }),
      ]);
      if (total >= MAX_ALERTS) throw new ConflictException(`You can have up to ${MAX_ALERTS} alerts. Remove one first.`);
      if (email && withEmail >= MAX_EMAIL_ALERTS) {
        throw new ConflictException(`Up to ${MAX_EMAIL_ALERTS} alerts can use the email digest.`);
      }

      const row = await tx.notificationRule.create({
        data: { userId, name: dto.name.trim(), bell, email, conditions: conditions as unknown as Prisma.InputJsonValue },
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
    const existing = await this.prisma.notificationRule.findFirst({ where: { id, userId } });
    if (!existing) throw new NotFoundException('Alert not found');

    const conditions = dto.conditions ? await this.resolve(userId, parseConditions(dto.conditions)) : null;
    const bell = dto.bell ?? existing.bell;
    const email = dto.email ?? existing.email;
    if (!bell && !email) throw new BadRequestException('Choose the bell, the email digest, or both');

    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT user_id FROM users WHERE user_id = ${userId}::uuid FOR UPDATE`;
      if (email && !existing.email) {
        const withEmail = await tx.notificationRule.count({ where: { userId, email: true } });
        if (withEmail >= MAX_EMAIL_ALERTS) {
          throw new ConflictException(`Up to ${MAX_EMAIL_ALERTS} alerts can use the email digest.`);
        }
      }
      const row = await tx.notificationRule.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.enabled !== undefined ? { enabled: dto.enabled } : {}),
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

  async remove(userId: string, id: string) {
    const removed = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.notificationRule.deleteMany({ where: { id, userId } });
      if (count > 0) {
        await this.audit.logAction(
          { actorId: userId, actorType: 'user', action: 'alert_delete', entityType: 'notification_rule', entityId: id },
          tx,
        );
      }
      return count > 0;
    });
    if (!removed) throw new NotFoundException('Alert not found');
    return { id, removed: true };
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
