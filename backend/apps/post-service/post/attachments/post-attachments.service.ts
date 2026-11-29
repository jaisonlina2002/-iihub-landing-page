import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import type { Readable } from 'node:stream';

import sharp from 'sharp';

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';

import { AuditService } from '../../../../libs/audit/audit.service';
import { PrismaService } from '../../../../libs/database/postgres/prisma.service';
import {
  type AttachmentAccess,
  DOCUMENT_ACCESS_ERRORS,
  mayDownloadDirectly,
} from '../document-access/document-access.policy';
import {
  OBJECT_STORAGE,
  type ObjectStorage,
  STORAGE_AREAS,
  StorageObjectNotFoundError,
} from '../../../../libs/storage/object-storage';
import { type IncomingFile, inspectUpload } from './attachment-policy';
import { PostAccessService } from './post-access.service';
import { isNdaEligibleType } from '../../../feed-service/posts/post-visibility';

export const ATTACHMENT_ERRORS = {
  NOT_FOUND: 'Attachment not found.',
  PENDING_SCAN:
    "This file is not ready yet. Try again in a moment.",
  INFECTED: "This file can't be uploaded. Try another one.",
  SCAN_FAILED: 'This file could not be checked. Remove it and upload it again.',
  FILE_MISSING: 'The file for this attachment is no longer available.',
  STORAGE_UNAVAILABLE: 'File storage is unavailable. Please try again.',
  SAVE_FAILED: 'The attachment could not be saved. Please try again.',
  ON_REQUEST_IMAGE: 'Images are shown in the post, so they cannot be shared on request.',
  ON_REQUEST_TYPE: 'Only project, research and startup posts can share files on request.',
} as const;

/**
 * pending   stored, waiting for the malware scan (async worker) - not downloadable
 * clean     scanned clean - downloadable by those allowed to see it
 * infected  the scanner found malware - never served, deleted after 30 days
 * failed    a real problem (stored file gone or unreadable) - never served
 * stalled   scanner unreachable for three days - file kept; the uploader may
 *           still open it, readers only see a placeholder
 * Kept in post_attachments.scan_status (AttachmentScanService writes it).
 */
export type ScanStatus = 'pending' | 'clean' | 'infected' | 'failed' | 'stalled';
const SCAN_STATUSES: readonly ScanStatus[] = ['pending', 'clean', 'infected', 'failed', 'stalled'];

/** Readers (feed, applications) only ever see these metadata rows; they never
 *  get bytes for an unscanned file. Infected and failed files are the owner's
 *  business. */
const READER_VISIBLE = { scanStatus: { in: ['pending', 'clean', 'stalled'] } };

/** The feed's filter: readers get READER_VISIBLE; the post's author also gets
 *  their failed and infected files, so their own card says what to replace. */
const feedVisible = (ownPostIds: readonly string[]) =>
  ownPostIds.length === 0 ? READER_VISIBLE : { OR: [READER_VISIBLE, { postId: { in: [...ownPostIds] } }] };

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

/** A resized, display-only copy of a clean image attachment. */
export interface AttachmentDisplayImage {
  content: Buffer;
  contentType: 'image/webp';
  sizeBytes: number;
}

/** The two widths the feed asks for; anything else is refused. */
export const ATTACHMENT_DISPLAY_WIDTHS = [480, 960] as const;
export type AttachmentDisplayWidth = (typeof ATTACHMENT_DISPLAY_WIDTHS)[number];
const DISPLAY_TYPE = /^image\/(png|jpe?g|webp)$/i;

interface AttachmentRow {
  id: string;
  postId: string;
  storageRef: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  createdAt: Date;
  /** Only the uploader may open a pending or stalled file on the author route. */
  uploadedBy?: string;
  /** Absent only in old test fixtures; treated as 'open'. */
  access?: string;
  /** Absent only in old test fixtures; treated as 'pending'. */
  scanStatus?: string;
}

const statusOf = (row: AttachmentRow): ScanStatus =>
  (SCAN_STATUSES as readonly string[]).includes(row.scanStatus ?? '') ? (row.scanStatus as ScanStatus) : 'pending';

const toView = (row: AttachmentRow, scanStatus: ScanStatus = statusOf(row)): AttachmentView => ({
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
    @Optional() private readonly audit?: AuditService,
  ) {}

  /**
   * Validate -> store in quarantine -> record (pending). The malware scan runs
   * later in the async container (AttachmentScanService), never inside this
   * request: a 50 MB file must not hold an API connection. The storage write and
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

    return toView(row);
  }

  async list(userId: string, postId: string): Promise<AttachmentView[]> {
    await this.access.findManageablePost(userId, postId);
    const rows = await this.prisma.postAttachment.findMany({
      where: { postId },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((row) => toView(row));
  }

  /**
   * Author route: the uploader may open their OWN file while it is pending or
   * stalled (it is still in quarantine, never shown to other users). Clean
   * files follow the normal rule; infected and failed files are never served.
   */
  async download(
    userId: string,
    postId: string,
    attachmentId: string,
  ): Promise<AttachmentDownload> {
    const row = await this.findAttachment(userId, postId, attachmentId);
    const status = statusOf(row);
    if (status === 'pending' || status === 'stalled') {
      if (row.uploadedBy !== userId) throw new NotFoundException(ATTACHMENT_ERRORS.NOT_FOUND);
      return this.readStored(row, 'quarantine');
    }
    const file = await this.readClean(row);
    await this.logDownload(userId, row);
    return file;
  }

  /**
   * Metadata of one post's attachments for the feed reader (M2-5-PST-09),
   * including the scan status. No owner check here: the feed service only
   * calls it after finding a published post. A pending file is listed -
   * metadata is safe - but downloadForFeed refuses it. Infected and failed
   * files are not listed to readers at all; `isAuthor` lists them for the
   * post's author (metadata only - they are never downloadable).
   */
  async listForFeed(postId: string, isAuthor = false): Promise<AttachmentView[]> {
    const rows = await this.prisma.postAttachment.findMany({
      where: { postId, ...feedVisible(isAuthor ? [postId] : []) },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((row) => toView(row));
  }

  /**
   * For the feed list: every post's attachments with metadata and scan
   * status, one query for all the posts of a page (the status is a column,
   * so no storage call per file). The card draws pictures from the clean
   * images and file cards from the documents; the feed's `attachmentCount`
   * and `coverId` are derived from these same rows, so the three always
   * agree. Only objects in the clean area are ever marked clean.
   * `ownPostIds`: the viewer's own posts among them (see listForFeed).
   */
  async attachmentsFor(postIds: string[], ownPostIds: readonly string[] = []): Promise<Map<string, AttachmentView[]>> {
    const out = new Map<string, AttachmentView[]>();
    if (postIds.length === 0) return out;
    const rows = await this.prisma.postAttachment.findMany({
      where: { postId: { in: postIds }, ...feedVisible(ownPostIds) },
      orderBy: { createdAt: 'asc' },
    });
    for (const row of rows) {
      const list = out.get(row.postId) ?? [];
      list.push(toView(row));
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
    const file = await this.readClean(row);
    await this.logDownload(viewerUserId, row);
    return file;
  }

  /**
   * A small WebP for inline display, with the SAME reader checks as
   * `downloadForFeed` (post scope, scan clean, on_request approval). The
   * original is still the only thing the download and full-size viewer get.
   * The bytes are never cached on disk: a row's access can change at any time.
   */
  async displayForFeed(
    postId: string,
    attachmentId: string,
    viewerUserId: string,
    width: number,
  ): Promise<AttachmentDisplayImage> {
    if (!(ATTACHMENT_DISPLAY_WIDTHS as readonly number[]).includes(width)) {
      throw new BadRequestException('Image width must be 480 or 960.');
    }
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
    if (!DISPLAY_TYPE.test(row.contentType)) {
      throw new BadRequestException('This file cannot be displayed as a picture.');
    }
    const file = await this.readClean(row);
    const chunks: Buffer[] = [];
    for await (const chunk of file.content) chunks.push(Buffer.from(chunk));
    try {
      const content = await sharp(Buffer.concat(chunks))
        .rotate()
        .resize({ width, withoutEnlargement: true })
        .webp({ quality: 80 })
        .toBuffer();
      return { content, contentType: 'image/webp', sizeBytes: content.length };
    } catch (error) {
      this.logger.error(`Resizing attachment ${row.id} failed: ${(error as Error).message}`);
      throw new ServiceUnavailableException('This picture cannot be displayed right now.');
    }
  }

  /** One audit row per file actually handed out (after every check passed). */
  private async logDownload(userId: string, row: { id: string; postId: string }): Promise<void> {
    await this.audit?.logAction({
      actorId: userId,
      actorType: 'user',
      action: 'attachment_download',
      entityType: 'post_attachment',
      entityId: row.id,
      newValue: { postId: row.postId },
    });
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
    // On request is for documents on IP-bearing posts. An image is part of the
    // post itself, and an event or lab slot has nothing to protect.
    if (access === 'on_request' && previous !== 'on_request') {
      if (row.contentType.startsWith('image/')) throw new BadRequestException(ATTACHMENT_ERRORS.ON_REQUEST_IMAGE);
      const post = await this.prisma.post.findFirst({ where: { id: postId }, select: { postType: true } });
      if (!post || !isNdaEligibleType(post.postType)) throw new BadRequestException(ATTACHMENT_ERRORS.ON_REQUEST_TYPE);
    }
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
    return toView(updated);
  }

  private async readClean(row: AttachmentRow): Promise<AttachmentDownload> {
    const status = statusOf(row);
    if (status === 'pending' || status === 'stalled') throw new ConflictException(ATTACHMENT_ERRORS.PENDING_SCAN);
    if (status === 'infected') throw new ConflictException(ATTACHMENT_ERRORS.INFECTED);
    if (status === 'failed') throw new ConflictException(ATTACHMENT_ERRORS.SCAN_FAILED);
    return this.readStored(row, 'clean');
  }

  /** The bytes of one attachment from a named storage area, with no status check. */
  private async readStored(row: AttachmentRow, area: 'clean' | 'quarantine'): Promise<AttachmentDownload> {
    try {
      const content = await this.storage.read(area, row.storageRef);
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
