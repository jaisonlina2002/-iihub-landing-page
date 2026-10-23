import { Injectable, NotFoundException } from '@nestjs/common';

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
  constructor(private readonly prisma: PrismaService) {}

  /** Parses the file and, only if it is a readable resume, stores it (replacing any earlier one). */
  async save(
    userId: string,
    file: UploadedResume | undefined,
  ): Promise<{ fields: ParsedResume; file: ResumeInfo }> {
    // Throws a 400 for a missing, empty, unsupported or unreadable file, so
    // nothing unreadable is ever stored.
    const fields = parseResumeText(await extractResumeText(file));
    const upload = file as UploadedResume;
    const kind = detectKind(upload)!;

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
