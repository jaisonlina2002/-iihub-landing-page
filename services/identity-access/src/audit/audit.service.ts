import { Injectable } from '@nestjs/common';
import { AdminAction, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Legal values for admin_actions.action.
 *
 * The column is VARCHAR(20) rather than a Postgres enum to stay consistent
 * with the rest of the schema (account_state, account_role, ...). The type
 * still gives compile-time safety, so a typo cannot be written at runtime.
 */
export const ADMIN_ACTIONS = [
  'approve',
  'reject',
  'suspend',
  'role_change',
  'provider_config',
] as const;

export type AdminActionKind = (typeof ADMIN_ACTIONS)[number];

export interface LogActionInput {
  actorUserId: string;
  action: AdminActionKind;
  targetType: string;
  targetId: string;
  oldValue?: unknown;
  newValue?: unknown;
  ip?: string;
}

/**
 * Write path for the append-only admin_actions audit trail.
 *
 * Deliberately exposes no update() or delete(): admin_actions is written once
 * and never mutated. A BEFORE UPDATE OR DELETE trigger in the migration
 * enforces the same rule at the database, so the guarantee holds even for
 * callers that bypass this service.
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
   */
  async logAction(input: LogActionInput): Promise<void> {
    await this.prisma.adminAction.create({
      data: {
        actorUserId: input.actorUserId,
        action: input.action,
        targetType: input.targetType,
        targetId: input.targetId,
        oldValue: input.oldValue as Prisma.InputJsonValue | undefined,
        newValue: input.newValue as Prisma.InputJsonValue | undefined,
        ip: input.ip,
      },
    });
  }

  async listByTarget(
    targetType: string,
    targetId: string,
  ): Promise<AdminAction[]> {
    return this.prisma.adminAction.findMany({
      where: { targetType, targetId },
      orderBy: { createdAt: 'asc' },
    });
  }
}
