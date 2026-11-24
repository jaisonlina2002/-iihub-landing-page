import { LOGO_OBJECT_STORAGE } from '../../../libs/storage/storage.module';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';

import {
  ForbiddenException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';

import { AuditService } from '../../../libs/audit/audit.service';
import { FORBIDDEN_MESSAGE } from '../../identity-service/auth/rbac/rbac.constants';
import {
  type ObjectStorage,
  StorageObjectNotFoundError,
  STORAGE_AREAS,
} from '../../../libs/storage/object-storage';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { LOGO_MESSAGES } from './logo.constants';
import { EventOutboxService } from '../../../libs/events/event-outbox.service';
import { SUBJECT_INSTITUTION, SUBJECT_ORG } from '../../../libs/contracts/events';
import { inspectLogo, type IncomingLogoFile } from './logo-policy';

/** pending: waiting for the background scan (LogoScanService); infected and failed are never shown. */
export type LogoStatus = 'pending' | 'clean' | 'infected' | 'failed';
const LOGO_STATUSES: readonly LogoStatus[] = ['pending', 'clean', 'infected', 'failed'];

export interface LogoView {
  status: LogoStatus;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  uploadedAt: Date;
}

/** The account a logo is managed for, resolved from the session. */
interface LogoAccount {
  kind: 'organization' | 'institution';
  accountType: 'organization' | 'institution';
  accountId: string;
  slug: string | null;
}

interface LogoRow {
  id: string;
  storageRef: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  createdAt: Date;
  scanStatus: string;
}

const SELECT = {
  id: true,
  storageRef: true,
  fileName: true,
  contentType: true,
  sizeBytes: true,
  createdAt: true,
  scanStatus: true,
} as const;

export interface PublicLogoDownload {
  fileName: string;
  contentType: string;
  sizeBytes: number;
  content: Readable;
}

/** Session context for the audit row; identical to the account service's. */
export interface LogoRequestContext {
  sessionId?: string;
  ipAddress?: string;
  userAgent?: string;
}

/**
 * Organisation and institution logos. Same pipeline as post attachments:
 * validate -> quarantine (status 'pending') -> the async container scans it
 * (LogoScanService) -> served only once clean, and only then does the public
 * page point at it. The upload never waits for the scanner.
 */
@Injectable()
export class OrgLogoService {
  private readonly logger = new Logger(OrgLogoService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(LOGO_OBJECT_STORAGE) private readonly storage: ObjectStorage,
    @Optional() private readonly events?: EventOutboxService,
  ) {}

  /* ---------------------------------------------------------------- the account */

  /**
   * The session tells us the account type; the membership and the account row
   * tell us it is a live active admin of a real organisation/institution.
   * Nothing from the request is trusted.
   */
  private async resolveAccount(userId: string): Promise<LogoAccount> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { accountType: true, accountState: true },
    });
    if (!user || user.accountState !== 'active') {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }

    const isOrg = user.accountType === 'organization';
    if (!isOrg && user.accountType !== 'institution') {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }

    if (isOrg) {
      const membership = await this.prisma.orgMember.findFirst({
        where: { userId, status: 'active', role: 'admin' },
        select: { org: { select: { id: true, slug: true, deletedAt: true } } },
      });
      if (!membership || membership.org.deletedAt) {
        throw new ForbiddenException(FORBIDDEN_MESSAGE);
      }
      return {
        kind: 'organization',
        accountType: 'organization',
        accountId: membership.org.id,
        slug: membership.org.slug,
      };
    }

    const membership = await this.prisma.institutionMember.findFirst({
      where: { userId, status: 'active', role: 'admin' },
      select: { institution: { select: { institutionId: true, slug: true, deletedAt: true } } },
    });
    if (!membership || membership.institution.deletedAt) {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }
    return {
      kind: 'institution',
      accountType: 'institution',
      accountId: membership.institution.institutionId,
      slug: membership.institution.slug,
    };
  }

  /* ------------------------------------------------------------------ upload */

  async upload(
    userId: string,
    file: IncomingLogoFile | undefined,
    ctx?: LogoRequestContext,
  ): Promise<{ status: LogoStatus }> {
    const account = await this.resolveAccount(userId);
    const inspected = await inspectLogo(file);
    const upload = file as IncomingLogoFile;

    // Opaque and unguessable; the user's file name never becomes a key.
    const storageRef = randomUUID();
    try {
      await this.storage.put('quarantine', storageRef, Readable.from(upload.buffer));
    } catch (error) {
      this.logger.error(`Storing a logo failed: ${(error as Error).message}`);
      throw new ServiceUnavailableException(LOGO_MESSAGES.STORAGE_UNAVAILABLE);
    }

    const previous = await this.prisma.orgLogo.findUnique({
      where: { accountType_accountId: { accountType: account.accountType, accountId: account.accountId } },
      select: { storageRef: true },
    });

    try {
      await this.prisma.orgLogo.upsert({
        where: { accountType_accountId: { accountType: account.accountType, accountId: account.accountId } },
        create: {
          accountType: account.accountType,
          accountId: account.accountId,
          storageRef,
          fileName: inspected.fileName,
          contentType: inspected.contentType,
          sizeBytes: inspected.sizeBytes,
          uploadedBy: userId,
        },
        update: {
          storageRef,
          fileName: inspected.fileName,
          contentType: inspected.contentType,
          sizeBytes: inspected.sizeBytes,
          uploadedBy: userId,
          scanStatus: 'pending',
          scanAttempts: 0,
          nextScanAt: new Date(),
          scannedAt: null,
          createdAt: new Date(),
        },
        select: SELECT,
      });
    } catch (error) {
      this.logger.error(`Saving the logo record failed: ${(error as Error).message}`);
      await this.discardObject(storageRef);
      throw new InternalServerErrorException(LOGO_MESSAGES.SAVE_FAILED);
    }
    // Only after the new record exists, remove the old object.
    if (previous && previous.storageRef !== storageRef) {
      await this.discardObject(previous.storageRef);
    }

    await this.audit.logAction({
      actorId: userId,
      actorType: 'user',
      action: 'logo_upload',
      entityType: 'org_logo',
      entityId: account.accountId,
      newValue: { kind: account.kind, sizeBytes: inspected.sizeBytes, contentType: inspected.contentType },
      sessionId: ctx?.sessionId,
      ipAddress: ctx?.ipAddress,
      userAgent: ctx?.userAgent,
    });

    return { status: 'pending' };
  }

  /** The account's logo status for its own admin (nothing else is shown). */
  async status(userId: string): Promise<LogoView> {
    const account = await this.resolveAccount(userId);
    const row = await this.prisma.orgLogo.findUnique({
      where: { accountType_accountId: { accountType: account.accountType, accountId: account.accountId } },
      select: SELECT,
    });
    if (!row) throw new NotFoundException(LOGO_MESSAGES.NOT_SET);
    return this.viewOf(row);
  }

  /** Removes the record and every stored object for the account. */
  async remove(userId: string, ctx?: LogoRequestContext): Promise<void> {
    const account = await this.resolveAccount(userId);
    const existing = await this.prisma.orgLogo.findUnique({
      where: { accountType_accountId: { accountType: account.accountType, accountId: account.accountId } },
      select: { storageRef: true },
    });
    if (!existing) throw new NotFoundException(LOGO_MESSAGES.NOT_SET);

    // deleteMany, not delete: when two requests delete at once, the loser answers 404 instead of a 500.
    const { count } = await this.prisma.orgLogo.deleteMany({
      where: { accountType: account.accountType, accountId: account.accountId },
    });
    if (count === 0) throw new NotFoundException(LOGO_MESSAGES.NOT_SET);

    await this.discardObject(existing.storageRef);
    await this.writeLogoUrl(account, null);

    await this.audit.logAction({
      actorId: userId,
      actorType: 'user',
      action: 'logo_delete',
      entityType: 'org_logo',
      entityId: account.accountId,
      newValue: { kind: account.kind },
      sessionId: ctx?.sessionId,
      ipAddress: ctx?.ipAddress,
      userAgent: ctx?.userAgent,
    });
  }

  /**
   * The approved public page's logo, only once it is clean. Not found in
   * every other case - there is nothing to distinguish.
   */
  async publicLogo(kind: 'organization' | 'institution', slug: string): Promise<PublicLogoDownload> {
    const account =
      kind === 'organization'
        ? await this.prisma.organization.findFirst({
            where: { slug, status: 'approved', deletedAt: null },
            select: { id: true },
          })
        : await this.prisma.institution.findFirst({
            where: { slug, status: 'approved', deletedAt: null },
            select: { institutionId: true },
          });
    if (!account) throw new NotFoundException(LOGO_MESSAGES.PAGE_NOT_FOUND);

    const id = kind === 'organization' ? (account as { id: string }).id : (account as { institutionId: string }).institutionId;
    const row = await this.prisma.orgLogo.findUnique({
      where: { accountType_accountId: { accountType: kind, accountId: id } },
      select: SELECT,
    });
    if (!row || row.scanStatus !== 'clean') throw new NotFoundException(LOGO_MESSAGES.NOT_SET);

    try {
      const content = await this.storage.read('clean', row.storageRef);
      return { fileName: row.fileName, contentType: row.contentType, sizeBytes: row.sizeBytes, content };
    } catch (error) {
      if (error instanceof StorageObjectNotFoundError) throw new NotFoundException(LOGO_MESSAGES.NOT_SET);
      this.logger.error(`Reading a logo failed: ${(error as Error).message}`);
      throw new ServiceUnavailableException(LOGO_MESSAGES.STORAGE_UNAVAILABLE);
    }
  }

  /* ------------------------------------------------------------------ helpers */

  private viewOf(row: LogoRow): LogoView {
    const status: LogoStatus = (LOGO_STATUSES as readonly string[]).includes(row.scanStatus)
      ? (row.scanStatus as LogoStatus)
      : 'pending';
    return {
      status,
      fileName: row.fileName,
      contentType: row.contentType,
      sizeBytes: row.sizeBytes,
      uploadedAt: row.createdAt,
    };
  }

  /** Points the public page at the stable logo route (or clears it). Also used by LogoScanService. */
  async writeLogoUrl(account: Pick<LogoAccount, 'kind' | 'accountId'>, logoUrl: string | null): Promise<void> {
    try {
      if (account.kind === 'organization') {
        await this.prisma.organization.updateMany({
          where: { id: account.accountId, deletedAt: null },
          data: { logoUrl },
        });
        await this.events?.add({ subject: SUBJECT_ORG, payload: { organizationId: account.accountId } }, this.prisma);
      } else {
        await this.prisma.institution.updateMany({
          where: { institutionId: account.accountId, deletedAt: null },
          data: { logoUrl },
        });
        await this.events?.add({ subject: SUBJECT_INSTITUTION, payload: { institutionId: account.accountId } }, this.prisma);
      }
    } catch (error) {
      // The page keeps its initial tile; the logo is still stored and safe.
      this.logger.error(`Setting the page logo URL failed: ${(error as Error).message}`);
    }
  }

  private async discardObject(storageRef: string): Promise<void> {
    for (const area of STORAGE_AREAS) {
      try {
        await this.storage.remove(area, storageRef);
      } catch (error) {
        this.logger.error(`Removing a stored logo failed: ${(error as Error).message}`);
      }
    }
  }
}
