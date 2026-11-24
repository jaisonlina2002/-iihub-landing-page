import { createHash, randomUUID } from 'node:crypto';

import { ConflictException, Inject, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';

import { safeUploadName } from '../../../media-service/media/upload-guard';
import { MEDIA_STORE } from '../../../media-service/media-store/media-assets.service';
import type { MediaStore } from '../../../media-service/media-store/media-store';
import { PrismaService } from '../../../../libs/database/postgres/prisma.service';
import { readResumeContent, resumePath } from './resume-files';
import { parseResumeText, type ParsedResume } from './resume-parser';
import { parsedFromJson, type ResumeImportMeta } from './resume-import';
import { LocalResumeTextExtractor, RESUME_TEXT_EXTRACTOR, type ResumeTextExtractor } from './resume-text-extractor';
import {
  detectKind,
  RESUME_CONTENT_TYPES,
  RESUME_MESSAGES,
  type ResumeKind,
  type UploadedResume,
} from './resume-text';

/** What is kept about a stored resume, without the file itself. */
export interface ResumeInfo {
  fileName: string;
  contentType: string;
  sizeBytes: number;
  uploadedAt: Date;
  /** Whether a scanner has cleared the file. Only 'clean' is ever served. */
  scanStatus: ResumeScanStatus;
}

export interface StoredResume extends ResumeInfo {
  content: Uint8Array;
}

/**
 * Whether a scanner has cleared the stored file.
 *
 *  - clean      the file may be downloaded.
 *  - pending    waiting for the background scan (ResumeScanService), not served.
 *  - infected   a scanner found something; the file is removed, never served.
 *  - failed     could not be scanned; the person uploads it again.
 */
export type ResumeScanStatus = 'clean' | 'pending' | 'infected' | 'failed';

/**
 * The column is CHECK-constrained to these three values; this says so in the
 * type. Anything unexpected is treated as 'pending', which is the safe answer:
 * a file whose state is not understood is not served.
 */
function asScanStatus(value: string): ResumeScanStatus {
  if (value === 'clean' || value === 'infected' || value === 'failed') return value;
  return 'pending';
}

/**
 * Control characters and path separators out; a download name only.
 *
 * The name the guard validated is the name that is stored and served, so the
 * two can never disagree.
 */
function safeFileName(name: string): string {
  return safeUploadName(name) ?? 'resume';
}

/**
 * Reads an uploaded resume, keeps it for its owner, and returns the profile
 * fields it contains.
 *
 * The parsed fields are only SUGGESTIONS for the person to review; they are
 * saved by the normal profile-setup steps, never by this service. The file
 * itself is stored one-per-user, and every method here acts on the given
 * user id only - there is no way to ask for someone else's resume.
 */
@Injectable()
export class ResumeService {
  // A resume the parser cannot read shows the user nothing, so an unreadable
  // file is never invisible here either. The log carries only the file kind,
  // its size, counts and timing - never the resume's content.
  private readonly logger = new Logger(ResumeService.name);

  constructor(
    private readonly prisma: PrismaService,
    // The media store (documents/resumes). Optional only so older unit tests
    // can build the service without it; then the file stays in the row.
    @Optional() @Inject(MEDIA_STORE) private readonly store?: MediaStore,
    // Opens the PDF/Word file: in the media processor sandbox on staging and
    // production, in-process in development and tests.
    @Optional() @Inject(RESUME_TEXT_EXTRACTOR) private readonly extractor: ResumeTextExtractor = new LocalResumeTextExtractor(),
  ) {}

  /** Parses the file and, only if it is a readable resume, stores it (replacing any earlier one). */
  async save(
    userId: string,
    file: UploadedResume | undefined,
  ): Promise<{
    fields: ParsedResume;
    file: ResumeInfo;
    previous: ParsedResume | null;
    importMeta: ResumeImportMeta;
  }> {
    // Throws a 400 for a missing, empty, unsupported or unreadable file, so
    // nothing unreadable is ever stored.
    const startedAt = Date.now();
    const upload = file as UploadedResume;
    // detectKind is safe to call even on a broken file; it just reports null.
    const kindLog = detectKind(upload) ?? 'unknown';
    const bytes = upload?.buffer?.length ?? 0;
    let text: string;
    let kind: ResumeKind;
    let annotationLinks: { linkedin?: string; portfolio?: string } | undefined;
    try {
      const extracted = await this.extractor.extract(file);
      text = extracted.text;
      kind = extracted.kind;
      annotationLinks = extracted.links;
    } catch (error) {
      this.logger.warn(
        `resume.parse.unreadable kind=${kindLog} bytes=${bytes} ms=${Date.now() - startedAt}`,
      );
      throw error;
    }
    let fields: ParsedResume;
    try {
      fields = parseResumeText(text, annotationLinks);
    } catch (error) {
      this.logger.error(
        `resume.parse.error kind=${kind} bytes=${bytes} ms=${Date.now() - startedAt}`,
      );
      throw error;
    }
    const counts = {
      education: fields.education.length,
      experience: fields.experience.length,
      skills: fields.skills.length,
      languages: fields.languages.length,
    };
    const total =
      counts.education + counts.experience + counts.skills + counts.languages;
    if (total === 0) {
      // The file stored nothing usable - a person always deserves this in
      // the log so the team can tell a real bug from a strange format at a
      // glance. No name, email or resume body is logged.
      this.logger.warn(
        `resume.parse.empty kind=${kind} bytes=${bytes} ms=${Date.now() - startedAt}`,
      );
    } else {
      this.logger.log(
        `resume.parse.ok kind=${kind} bytes=${bytes} education=${counts.education} experience=${counts.experience} skills=${counts.skills} languages=${counts.languages} ms=${Date.now() - startedAt}`,
      );
    }

    // The file is stored as 'pending' and scanned in the background by the
    // async container (ResumeScanService), never inside this request. The
    // parsed fields reach the person now; the file is served only once clean.

    // The file goes to the media store first; the row points at it. The
    // replaced file is removed only after the row is saved, so a failure on
    // either side never leaves the person without a resume.
    const previous = await this.prisma.userResume.findUnique({
      where: { userId },
      select: { storageRef: true, content: true, scanStatus: true, fileName: true, contentType: true },
    });
    const previousImport = await this.prisma.resumeImport.findFirst({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      select: { parsed: true },
    });
    const previousFields = previousImport
      ? parsedFromJson(previousImport.parsed)
      : previous ? await this.readPrevious(previous) : null;
    const storageRef = this.store ? randomUUID() : null;
    if (this.store && storageRef) await this.store.put(resumePath(storageRef), upload.buffer);
    const data = {
      fileName: safeFileName(upload.originalname),
      contentType: RESUME_CONTENT_TYPES[kind],
      sizeBytes: upload.buffer.length,
      content: storageRef ? null : new Uint8Array(upload.buffer),
      storageRef,
      uploadedAt: new Date(),
      scanStatus: 'pending',
      scanAttempts: 0,
      nextScanAt: new Date(),
      scannedAt: null,
    };
    let stored;
    try {
      stored = await this.prisma.userResume.upsert({
        where: { userId },
        create: { userId, ...data },
        update: data,
        select: {
          fileName: true,
          contentType: true,
          sizeBytes: true,
          uploadedAt: true,
          scanStatus: true,
        },
      });
    } catch (error) {
      if (this.store && storageRef) await this.store.remove(resumePath(storageRef)).catch(() => undefined);
      throw error;
    }
    if (this.store && previous?.storageRef) {
      await this.store.remove(resumePath(previous.storageRef)).catch(() => undefined);
    }
    const evidence = annotationLinks && (annotationLinks.linkedin || annotationLinks.portfolio)
      ? { annotationLinks }
      : null;
    const importMeta: ResumeImportMeta = {
      checksum: createHash('sha256').update(upload.buffer).digest('hex'),
      fileName: safeFileName(upload.originalname),
      fileKind: kind,
      extractor: kind === 'pdf' ? 'pdfjs' : 'mammoth',
      reader: 'rules',
      textLength: text.length,
      evidence,
    };
    return {
      fields,
      file: { ...stored, scanStatus: asScanStatus(stored.scanStatus) },
      previous: previousFields,
      importMeta,
    };
  }

  private async readPrevious(row: {
    storageRef: string | null;
    content: Uint8Array | null;
    scanStatus: string;
    fileName: string;
    contentType: string;
  }): Promise<ParsedResume | null> {
    if (row.scanStatus === 'infected') return null;
    try {
      const content = Buffer.from(await readResumeContent(this.store, row));
      const kind: ResumeKind | undefined = row.contentType === RESUME_CONTENT_TYPES.pdf
        ? 'pdf'
        : row.contentType === RESUME_CONTENT_TYPES.docx ? 'docx' : undefined;
      if (!kind) return null;
      // Read through the same checks and the same (isolated) extractor.
      const extracted = await this.extractor.extract({
        buffer: content,
        originalname: `previous.${kind}`,
        mimetype: row.contentType,
        size: content.length,
      });
      return parseResumeText(extracted.text, extracted.links);
    } catch {
      this.logger.warn('resume.previous.unreadable');
      return null;
    }
  }

  /** The stored resume's details, or null when none was uploaded. */
  async info(userId: string): Promise<ResumeInfo | null> {
    const resume = await this.prisma.userResume.findUnique({
      where: { userId },
      select: {
        fileName: true,
        contentType: true,
        sizeBytes: true,
        uploadedAt: true,
        scanStatus: true,
      },
    });
    if (!resume) return null;
    return { ...resume, scanStatus: asScanStatus(resume.scanStatus) };
  }

  async download(userId: string): Promise<StoredResume> {
    const resume = await this.prisma.userResume.findUnique({
      where: { userId },
      select: {
        fileName: true,
        contentType: true,
        sizeBytes: true,
        uploadedAt: true,
        scanStatus: true,
        content: true,
        storageRef: true,
      },
    });
    if (!resume) throw new NotFoundException('No resume uploaded.');
    // Only a file a scanner has cleared is served. A resume that is still
    // waiting is refused whoever asks - the owner included.
    const scanStatus = asScanStatus(resume.scanStatus);
    if (scanStatus === 'infected') throw new ConflictException(RESUME_MESSAGES.INFECTED);
    if (scanStatus === 'failed') throw new ConflictException(RESUME_MESSAGES.SCAN_FAILED);
    if (scanStatus !== 'clean') throw new ConflictException(RESUME_MESSAGES.PENDING_SCAN);
    const { storageRef: _ref, content: _old, ...info } = resume;
    return { ...info, scanStatus, content: await readResumeContent(this.store, resume) };
  }

  async remove(userId: string): Promise<void> {
    const row = await this.prisma.userResume.findUnique({ where: { userId }, select: { storageRef: true } });
    await this.prisma.$transaction([
      this.prisma.userEducation.updateMany({
        where: { userId, source: 'resume' },
        data: { source: 'manual', resumeImportId: null },
      }),
      this.prisma.userEmployment.updateMany({
        where: { userId, source: 'resume' },
        data: { source: 'manual', resumeImportId: null },
      }),
      this.prisma.user.updateMany({
        where: { id: userId },
        data: { resumeFieldSources: {} },
      }),
      this.prisma.resumeImport.deleteMany({ where: { userId } }),
      this.prisma.userResume.deleteMany({ where: { userId } }),
    ]);
    if (this.store && row?.storageRef) await this.store.remove(resumePath(row.storageRef)).catch(() => undefined);
  }
}
