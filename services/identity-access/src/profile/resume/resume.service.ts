import { Injectable, Logger, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../../prisma/prisma.service';
import { parseResumeText, type ParsedResume } from './resume-parser';
import {
  detectKind,
  extractResumeText,
  RESUME_CONTENT_TYPES,
  type UploadedResume,
} from './resume-text';

/** What is kept about a stored resume, without the file itself. */
export interface ResumeInfo {
  fileName: string;
  contentType: string;
  sizeBytes: number;
  uploadedAt: Date;
}

export interface StoredResume extends ResumeInfo {
  content: Uint8Array;
}

/** Control characters and path separators out; a download name only. */
function safeFileName(name: string): string {
  // eslint-disable-next-line no-control-regex
  const cleaned = name.replace(/[\u0000-\u001f\u007f\\/]/g, '').trim().slice(-200);
  return cleaned || 'resume';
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

  constructor(private readonly prisma: PrismaService) {}

  /** Parses the file and, only if it is a readable resume, stores it (replacing any earlier one). */
  async save(
    userId: string,
    file: UploadedResume | undefined,
  ): Promise<{ fields: ParsedResume; file: ResumeInfo }> {
    // Throws a 400 for a missing, empty, unsupported or unreadable file, so
    // nothing unreadable is ever stored.
    const startedAt = Date.now();
    const upload = file as UploadedResume;
    // detectKind is safe to call even on a broken file; it just reports null.
    const kindLog = detectKind(upload) ?? 'unknown';
    const bytes = upload?.buffer?.length ?? 0;
    let text: string;
    try {
      text = await extractResumeText(file);
    } catch (error) {
      this.logger.warn(
        `resume.parse.unreadable reason=${(error as Error).message.slice(0, 80)} kind=${kindLog} bytes=${bytes} ms=${Date.now() - startedAt}`,
      );
      throw error;
    }
    // extractResumeText only returns when the file is a recognised kind.
    const kind = detectKind(upload)!;
    let fields: ParsedResume;
    try {
      fields = parseResumeText(text);
    } catch (error) {
      this.logger.error(
        `resume.parse.error kind=${kind} bytes=${bytes} ms=${Date.now() - startedAt} message=${(error as Error).message.slice(0, 200)}`,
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

    const data = {
      fileName: safeFileName(upload.originalname),
      contentType: RESUME_CONTENT_TYPES[kind],
      sizeBytes: upload.buffer.length,
      content: new Uint8Array(upload.buffer),
      uploadedAt: new Date(),
    };
    const stored = await this.prisma.userResume.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data,
      select: { fileName: true, contentType: true, sizeBytes: true, uploadedAt: true },
    });
    return { fields, file: stored };
  }

  /** The stored resume's details, or null when none was uploaded. */
  info(userId: string): Promise<ResumeInfo | null> {
    return this.prisma.userResume.findUnique({
      where: { userId },
      select: { fileName: true, contentType: true, sizeBytes: true, uploadedAt: true },
    });
  }

  async download(userId: string): Promise<StoredResume> {
    const resume = await this.prisma.userResume.findUnique({
      where: { userId },
      select: {
        fileName: true,
        contentType: true,
        sizeBytes: true,
        uploadedAt: true,
        content: true,
      },
    });
    if (!resume) throw new NotFoundException('No resume uploaded.');
    return resume;
  }

  /** Deleting when there is nothing stored is fine: the end state is the same. */
  async remove(userId: string): Promise<void> {
    await this.prisma.userResume.deleteMany({ where: { userId } });
  }
}
