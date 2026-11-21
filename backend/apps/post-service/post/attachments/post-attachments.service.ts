import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import type { Readable } from 'node:stream';

import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';

import { AuditService } from '../../../../libs/audit/audit.service';
import { PrismaService } from '../../../../libs/database/postgres/prisma.service';
import {
  type AttachmentAccess,
  DOCUMENT_ACCESS_ERRORS,
  mayDownloadDirectly,
} from '../document-access/document-access.policy';
import { MALWARE_SCANNER, type MalwareScanner, type ScanVerdict } from '../../../../libs/storage/malware-scanner';
import {
  OBJECT_STORAGE,
  type ObjectStorage,
  STORAGE_AREAS,
  StorageObjectNotFoundError,
} from '../../../../libs/storage/object-storage';
import { type IncomingFile, inspectUpload } from './attachment-policy';
import { PostAccessService } from './post-access.service';

export const ATTACHMENT_ERRORS = {
  NOT_FOUND: 'Attachment not found.',
  PENDING_SCAN:
    'This file is waiting for a security scan and cannot be opened yet.',
  INFECTED: 'This file failed the security scan and was not attached.',
  FILE_MISSING: 'The file for this attachment is no longer available.',
  STORAGE_UNAVAILABLE: 'File storage is unavailable. Please try again.',
  SAVE_FAILED: 'The attachment could not be saved. Please try again.',
} as const;

/**
 * pending  stored, waiting for a malware scan - cannot be downloaded
 * clean    scanned clean - downloadable by the post's account
 * missing  the record exists but its file does not (reported, never served)
 */
export type ScanStatus = 'pending' | 'clean' | 'missing';

/** Safe display metadata - no storage key, path or URL. */
export interface AttachmentView {
  id: string;
  postId: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  uploadedAt: Date;
  scanStatus: ScanStatus;
  /** open | on_request - the reader UI shows "Request access" for on_request. */
  access: AttachmentAccess;
}

export interface AttachmentDownload {
  fileName: string;
  contentType: string;
  sizeBytes: number;
  content: Readable;
}

interface AttachmentRow {
  id: string;
  postId: string;
  storageRef: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  createdAt: Date;
  /** Absent only in old test fixtures; treated as 'open'. */
  access?: string;
}

const toView = (row: AttachmentRow, scanStatus: ScanStatus): AttachmentView => ({
  id: row.id,
  postId: row.postId,
  fileName: row.fileName,
  contentType: row.contentType,
  sizeBytes: row.sizeBytes,
  uploadedAt: row.createdAt,
  scanStatus,
  access: row.access === 'on_request' ? 'on_request' : 'open',
});

/**
 * Post attachments (M2-5-PST-03). Files go to OBJECT_STORAGE under a
 * server-generated key; post_attachments (PST-01) holds the reference and the
 * display metadata. Every operation first checks that the caller's account
 * owns the post.
 */
@Injectable()
export class PostAttachmentsService {
  private readonly logger = new Logger(PostAttachmentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: PostAccessService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
    @Inject(MALWARE_SCANNER) private readonly scanner: MalwareScanner,
    @Optional() private readonly audit?: AuditService,
  ) {}

  /**
   * Validate -> store in quarantine -> scan -> record. The storage write and
   * the database insert are not one transaction: if the insert fails, the
   * stored object is deleted again (compensation); if the process dies in
   * between, AttachmentCleanupService removes the unreferenced object later.
   * The caller removes the temporary upload file (TempUploadCleanupInterceptor).
   */
  async upload(
    userId: string,
    postId: string,
    file: IncomingFile | undefined,
  ): Promise<AttachmentView> {
    await this.access.findManageablePost(userId, postId);
    const inspected = await inspectUpload(file);
    const upload = file as IncomingFile;

    // Opaque and unguessable; the user's file name never becomes a key or path.
    const storageRef = randomUUID();
    try {
      await this.storage.put('quarantine', storageRef, createReadStream(upload.path));
    } catch (error) {
      this.logger.error(
        `Storing an attachment for post ${postId} failed: ${(error as Error).message}`,
      );
      throw new ServiceUnavailableException(ATTACHMENT_ERRORS.STORAGE_UNAVAILABLE);
    }

    const verdict = await this.scan(storageRef);
    if (verdict === 'infected') {
      this.logger.warn(`Upload for post ${postId} was flagged by the malware scan`);
      throw new UnprocessableEntityException(ATTACHMENT_ERRORS.INFECTED);
    }

    let row: AttachmentRow;
    try {
      row = await this.prisma.postAttachment.create({
        data: {
          postId,
          storageRef,
          fileName: inspected.fileName,
          contentType: inspected.contentType,
          sizeBytes: inspected.sizeBytes,
          uploadedBy: userId,
        },
      });
    } catch (error) {
      this.logger.error(
        `Saving the attachment record for post ${postId} failed: ${(error as Error).message}`,
      );
      await this.discardObject(storageRef);
      throw new InternalServerErrorException(ATTACHMENT_ERRORS.SAVE_FAILED);
    }

    return toView(row, verdict === 'clean' ? 'clean' : 'pending');
  }

  async list(userId: string, postId: string): Promise<AttachmentView[]> {
    await this.access.findManageablePost(userId, postId);
    const rows = await this.prisma.postAttachment.findMany({
      where: { postId },
      orderBy: { createdAt: 'asc' },
    });
    return Promise.all(rows.map(async (row) => toView(row, await this.statusOf(row.storageRef))));
  }

  /**
   * Only objects in the clean area are ever read. A pending file is refused
   * with 409, whoever asks - owner access is not a substitute for scanning.
   */
  async download(
    userId: string,
    postId: string,
    attachmentId: string,
  ): Promise<AttachmentDownload> {
    const row = await this.findAttachment(userId, postId, attachmentId);
    return this.readClean(row);
  }

  /**
   * Metadata of one post's attachments for the feed reader (M2-5-PST-09),
   * including the scan status. No owner check here: the feed service only
   * calls it after finding a published post. A pending file is listed -
   * metadata is safe - but downloadForFeed refuses it.
   */
  async listForFeed(postId: string): Promise<AttachmentView[]> {
    const rows = await this.prisma.postAttachment.findMany({
      where: { postId },
      orderBy: { createdAt: 'asc' },
    });
    return Promise.all(rows.map(async (row) => toView(row, await this.statusOf(row.storageRef))));
  }

  /**
   * For the feed list: every post's attachments with metadata and scan
   * status, one query for all the posts of a page (plus the same per-file
   * storage check `listForFeed` does). The card draws pictures from the clean
   * images and file cards from the documents; the feed's `attachmentCount`
   * and `coverId` are derived from these same rows, so the three always
   * agree. Only objects in the clean area are ever marked clean.
   */
  async attachmentsFor(postIds: string[]): Promise<Map<string, AttachmentView[]>> {
    const out = new Map<string, AttachmentView[]>();
    if (postIds.length === 0) return out;
    const rows = await this.prisma.postAttachment.findMany({
      where: { postId: { in: postIds } },
      orderBy: { createdAt: 'asc' },
    });
    const withStatus = await Promise.all(
      rows.map(async (row) => ({ row, status: await this.statusOf(row.storageRef) })),
    );
    for (const { row, status } of withStatus) {
      const list = out.get(row.postId) ?? [];
      list.push(toView(row, status));
      out.set(row.postId, list);
    }
    return out;
  }

  /**
   * A published post's attachment for a signed-in reader (M2-5-PST-09). Same
   * rule as the owner route: only clean files are ever read, whoever asks.
   * An 'on_request' file is refused (403) to everyone but the post's
   * managers; readers go through document access (request -> token).
   */
  async downloadForFeed(postId: string, attachmentId: string, viewerUserId: string): Promise<AttachmentDownload> {
    // Scoped to the post the caller was authorised for: an attachment id from
    // another post is "not found", however it was obtained.
    const row = await this.prisma.postAttachment.findFirst({
      where: { id: attachmentId, postId },
      include: { post: { select: { id: true, accountType: true, accountId: true } } },
    });
    if (!row) throw new NotFoundException(ATTACHMENT_ERRORS.NOT_FOUND);
    if (row.access === 'on_request') {
      const isManager = await this.access.canManage(viewerUserId, row.post);
      if (!mayDownloadDirectly(row.access, isManager)) {
        throw new ForbiddenException(DOCUMENT_ACCESS_ERRORS.REQUEST_REQUIRED);
      }
    }
    return this.readClean(row);
  }

  /**
   * The clean bytes of one attachment with NO reader check. Only the document
   * access service calls it, after it has verified a download token and a
   * live grant (or that the caller manages the post).
   */
  async readForGrant(postId: string, attachmentId: string): Promise<AttachmentDownload> {
    const row = await this.prisma.postAttachment.findFirst({ where: { id: attachmentId, postId } });
    if (!row) throw new NotFoundException(ATTACHMENT_ERRORS.NOT_FOUND);
    return this.readClean(row);
  }

  /**
   * The owner chooses who may read a file: everyone who can see the post
   * ('open'), or only people they approve ('on_request'). Switching back to
   * 'open' keeps existing requests; they simply stop mattering.
   */
  async setAccess(
    userId: string,
    postId: string,
    attachmentId: string,
    access: AttachmentAccess,
    sessionId?: string,
  ): Promise<AttachmentView> {
    const row = await this.findAttachment(userId, postId, attachmentId);
    const previous = row.access === 'on_request' ? 'on_request' : 'open';
    const updated =
      previous === access
        ? row
        : await this.prisma.postAttachment.update({ where: { id: row.id }, data: { access } });
    if (previous !== access && this.audit) {
      await this.audit.logAction({
        actorId: userId,
        actorType: 'user',
        action: 'attachment_access_change',
        entityType: 'post_attachment',
        entityId: row.id,
        sessionId,
        oldValue: { access: previous },
        newValue: { access },
      });
    }
    return toView(updated, await this.statusOf(updated.storageRef));
  }

  private async readClean(row: AttachmentRow): Promise<AttachmentDownload> {
    const status = await this.statusOf(row.storageRef);
    if (status === 'pending') throw new ConflictException(ATTACHMENT_ERRORS.PENDING_SCAN);
    if (status === 'missing') return this.fileMissing(row);

    try {
      const content = await this.storage.read('clean', row.storageRef);
      return {
        fileName: row.fileName,
        contentType: row.contentType,
        sizeBytes: row.sizeBytes,
        content,
      };
    } catch (error) {
      if (error instanceof StorageObjectNotFoundError) return this.fileMissing(row);
      this.logger.error(`Reading attachment ${row.id} failed: ${(error as Error).message}`);
      throw new ServiceUnavailableException(ATTACHMENT_ERRORS.STORAGE_UNAVAILABLE);
    }
  }

  /** Removes the record, then its file unless another record still points at it. */
  async remove(userId: string, postId: string, attachmentId: string): Promise<void> {
    const row = await this.findAttachment(userId, postId, attachmentId);
    // deleteMany, not delete: when two requests delete the same attachment at
    // once, the one that finds nothing left answers 404 instead of a 500.
    const { count } = await this.prisma.postAttachment.deleteMany({
      where: { id: row.id, postId },
    });
    if (count === 0) throw new NotFoundException(ATTACHMENT_ERRORS.NOT_FOUND);

    const stillReferenced = await this.prisma.postAttachment.findFirst({
      where: { storageRef: row.storageRef },
      select: { id: true },
    });
    if (!stillReferenced) await this.discardObject(row.storageRef);
  }

  private async findAttachment(
    userId: string,
    postId: string,
    attachmentId: string,
  ): Promise<AttachmentRow> {
    await this.access.findManageablePost(userId, postId);
    // Scoped to the post the caller was authorised for: an attachment id from
    // another post is "not found", however it was obtained.
    const row = await this.prisma.postAttachment.findFirst({
      where: { id: attachmentId, postId },
    });
    if (!row) throw new NotFoundException(ATTACHMENT_ERRORS.NOT_FOUND);
    return row;
  }

  private async statusOf(storageRef: string): Promise<ScanStatus> {
    if (await this.storage.exists('clean', storageRef)) return 'clean';
    if (await this.storage.exists('quarantine', storageRef)) return 'pending';
    return 'missing';
  }

  /**
   * Runs the scanner over the quarantined object and moves it accordingly.
   * Anything that goes wrong leaves the file in quarantine - unusable, never
   * accidentally clean.
   */
  private async scan(storageRef: string): Promise<ScanVerdict> {
    let verdict: ScanVerdict;
    try {
      verdict = await this.scanner.scan(await this.storage.read('quarantine', storageRef));
    } catch (error) {
      this.logger.warn(`Malware scan could not run: ${(error as Error).message}`);
      return 'unavailable';
    }

    try {
      if (verdict === 'clean') await this.storage.move(storageRef, 'quarantine', 'clean');
      if (verdict === 'infected') await this.storage.move(storageRef, 'quarantine', 'infected');
    } catch (error) {
      this.logger.error(`Moving a scanned object failed: ${(error as Error).message}`);
      if (verdict === 'clean') return 'unavailable';
      await this.storage.remove('quarantine', storageRef).catch(() => undefined);
    }
    return verdict;
  }

  private async discardObject(storageRef: string): Promise<void> {
    for (const area of STORAGE_AREAS) {
      try {
        await this.storage.remove(area, storageRef);
      } catch (error) {
        // Left for AttachmentCleanupService; never fails the request.
        this.logger.error(`Removing stored object failed: ${(error as Error).message}`);
      }
    }
  }

  private fileMissing(row: AttachmentRow): never {
    this.logger.error(`Attachment ${row.id} has a record but no stored file`);
    throw new NotFoundException(ATTACHMENT_ERRORS.FILE_MISSING);
  }
}
