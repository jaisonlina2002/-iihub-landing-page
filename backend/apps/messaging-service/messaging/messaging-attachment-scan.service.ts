import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import type Redis from 'ioredis';

import { AuditService } from '../../../libs/audit/audit.service';
import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { MALWARE_SCANNER, scanWithEvidence, type MalwareScanner, type ScanResult } from '../../../libs/storage/malware-scanner';
import { OBJECT_STORAGE, type ObjectStorage } from '../../../libs/storage/object-storage';
import {
  backupActive,
  infectedColumns,
  legacyInfectedCutoff,
  sha256OfStream,
  unjudgedCutoff,
  type ScanEvidence,
} from '../../../libs/storage/quarantine';

export const CHAT_SCAN_LEASE_SECONDS = 300;
export const CHAT_SCAN_BATCH = 20;
export const CHAT_STALL_AFTER_DAYS = 3;
export const CHAT_SCAN_RETRY_CAP_MS = 15 * 60_000;
export const CHAT_PURGE_BATCH = 500;

interface ClaimedChatAttachment {
  id: string;
  conversation_id: string;
  storage_ref: string;
  uploader_id: string;
  scan_attempts: number;
  created_at: Date;
}

export type ChatScanOutcome = 'clean' | 'infected' | 'failed' | 'stalled' | 'retry' | 'gone';

/**
 * Malware scan and retention worker service for `message_attachments`.
 *
 * Uploaded chat files start in `quarantine` with `scanStatus = 'pending'`, are
 * claimed with `FOR UPDATE SKIP LOCKED`, scanned via ClamAV, and moved to
 * `clean` or `infected`. Only `scanStatus = 'clean'` rows are ever served.
 */
@Injectable()
export class MessagingAttachmentScanService {
  private readonly logger = new Logger(MessagingAttachmentScanService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
    @Inject(MALWARE_SCANNER) private readonly scanner: MalwareScanner,
    @Optional() private readonly audit?: AuditService,
    @Optional() @Inject(REDIS_CLIENT) private readonly redis?: Redis,
  ) {}

  async scanDue(limit = CHAT_SCAN_BATCH): Promise<Map<string, ChatScanOutcome>> {
    const claimed = await this.prisma.$queryRaw<ClaimedChatAttachment[]>`
      UPDATE message_attachments
         SET scan_attempts = scan_attempts + 1,
             next_scan_at = now() + make_interval(secs => ${CHAT_SCAN_LEASE_SECONDS})
       WHERE id IN (
         SELECT id FROM message_attachments
          WHERE scan_status IN ('pending', 'stalled') AND next_scan_at <= now()
          ORDER BY next_scan_at
          LIMIT ${limit}
          FOR UPDATE SKIP LOCKED)
      RETURNING id, conversation_id, storage_ref, uploader_id, scan_attempts, created_at`;

    const outcomes = new Map<string, ChatScanOutcome>();
    for (const row of claimed) {
      outcomes.set(
        row.id,
        await this.scanOne(row).catch((error: unknown) => {
          this.logger.error(`messaging.scan.error id=${row.id} ${(error as Error).message}`);
          return this.retryLater(row, (error as Error).message);
        }),
      );
    }
    return outcomes;
  }

  async purgeExpired(now: Date = new Date()): Promise<number> {
    if (await backupActive(this.redis)) return 0;
    const rows = await this.prisma.messageAttachment.findMany({
      where: {
        OR: [
          { scanStatus: { in: ['failed', 'stalled'] }, scannedAt: { lt: unjudgedCutoff(now) } },
          { scanStatus: 'infected', investigationHold: false, quarantinedUntil: { lte: now } },
          { scanStatus: 'infected', investigationHold: false, quarantinedUntil: null, scannedAt: { lt: legacyInfectedCutoff(now) } },
        ],
      },
      select: { id: true, storageRef: true },
      orderBy: { scannedAt: 'asc' },
      take: CHAT_PURGE_BATCH,
    });
    const removed: string[] = [];
    for (const row of rows) {
      try {
        await this.storage.remove('infected', row.storageRef);
        await this.storage.remove('quarantine', row.storageRef);
        removed.push(row.id);
      } catch (error) {
        this.logger.warn(`messaging.purge.file_kept id=${row.id} ${(error as Error).message.slice(0, 80)}`);
      }
    }
    if (removed.length === 0) return 0;
    const { count } = await this.prisma.messageAttachment.deleteMany({
      where: { id: { in: removed }, scanStatus: { in: ['infected', 'failed', 'stalled'] }, investigationHold: false },
    });
    return count;
  }

  private async scanOne(row: ClaimedChatAttachment): Promise<ChatScanOutcome> {
    if (await this.storage.exists('clean', row.storage_ref)) return this.finish(row, 'clean');
    if (!(await this.storage.exists('quarantine', row.storage_ref))) {
      this.logger.warn(`messaging.scan.file_gone id=${row.id}`);
      return this.finish(row, 'failed', 'file_gone');
    }

    let sha256: string;
    let result: ScanResult;
    try {
      sha256 = await sha256OfStream(await this.storage.read('quarantine', row.storage_ref));
      result = await scanWithEvidence(this.scanner, await this.storage.read('quarantine', row.storage_ref));
    } catch (error) {
      return this.retryLater(row, (error as Error).message);
    }
    if (result.verdict === 'unavailable') return this.retryLater(row, 'scanner returned unavailable');

    if (result.verdict === 'clean') {
      try {
        await this.storage.move(row.storage_ref, 'quarantine', 'clean');
      } catch (error) {
        return this.retryLater(row, `storage: ${(error as Error)?.message ?? 'unknown error'}`);
      }
      return this.finish(row, 'clean', undefined, { sha256 });
    }

    await this.storage.move(row.storage_ref, 'quarantine', 'infected').catch((error: unknown) => {
      this.logger.error(`messaging.scan.infected_move_failed id=${row.id} ${(error as Error).message.slice(0, 80)}`);
    });
    this.logger.warn(`messaging.scan.infected id=${row.id} conversation=${row.conversation_id}`);
    const evidence: ScanEvidence = { detection: result.detection, engine: result.engine };
    return this.finish(row, 'infected', result.detection ?? 'infected', { sha256, evidence });
  }

  private async retryLater(row: ClaimedChatAttachment, reason: string): Promise<ChatScanOutcome> {
    const now = Date.now();
    const error = (reason || 'scanner unavailable').slice(0, 300);
    if (now - row.created_at.getTime() >= CHAT_STALL_AFTER_DAYS * 86_400_000) {
      this.logger.warn(`messaging.scan.stalled id=${row.id} reason=${error}`);
      return this.finish(row, 'stalled', error);
    }
    const waitMs = Math.min(row.scan_attempts * row.scan_attempts * 10_000, CHAT_SCAN_RETRY_CAP_MS);
    await this.prisma.messageAttachment.updateMany({
      where: { id: row.id, scanStatus: { in: ['pending', 'stalled'] } },
      data: {
        nextScanAt: new Date(now + waitMs),
        lastScanError: error,
        lastScanErrorAt: new Date(now),
      },
    });
    return 'retry';
  }

  private async finish(
    row: ClaimedChatAttachment,
    status: 'clean' | 'infected' | 'failed' | 'stalled',
    reason?: string,
    proof: { sha256?: string; evidence?: ScanEvidence } = {},
  ): Promise<ChatScanOutcome> {
    const now = new Date();
    const { count } = await this.prisma.messageAttachment.updateMany({
      where: { id: row.id, scanStatus: { in: ['pending', 'stalled'] } },
      data: {
        scanStatus: status,
        scannedAt: now,
        ...(status === 'clean'
          ? { lastScanError: null, lastScanErrorAt: null }
          : { lastScanError: (reason ?? status).slice(0, 300), lastScanErrorAt: now }),
        ...(proof.sha256 ? { sha256: proof.sha256, sha256Status: 'computed' } : {}),
        ...(status === 'infected' && proof.sha256
          ? infectedColumns(proof.sha256, proof.evidence ?? { detection: null, engine: null }, now)
          : {}),
      },
    });
    if (count === 0) return 'gone';
    if (status === 'infected' || status === 'failed') {
      await this.audit?.logAction({
        actorId: row.uploader_id,
        actorType: 'system',
        action: status === 'infected' ? 'message_attachment_infected' : 'message_attachment_scan_failed',
        entityType: 'message_attachment',
        entityId: row.id,
        newValue: {
          scanStatus: status,
          conversationId: row.conversation_id,
          reason: reason ?? status,
          ...(status === 'infected'
            ? { sha256: proof.sha256 ?? null, detection: proof.evidence?.detection ?? null, engine: proof.evidence?.engine ?? null }
            : {}),
        },
      });
    }
    return status;
  }
}
