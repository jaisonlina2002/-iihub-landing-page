import { ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it, jest } from '@jest/globals';
import JSZip from 'jszip';

import type { PrismaService } from '../../../../libs/database/postgres/prisma.service';
import { ResumeService } from './resume.service';
import type { ResumeTextExtractor } from './resume-text-extractor';
import type { UploadedResume } from './resume-text';

const lines = [
  'Asha Rao', 'EDUCATION', 'B.E. Computer Science, PSG College of Technology, 2017 - 2021',
  'EXPERIENCE', 'Software Engineer, Infosys, Jul 2021 - Dec 2023', 'SKILLS', 'Java, SQL, AWS',
];

async function docx(): Promise<Buffer> {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file('word/document.xml', `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${lines.map((line) => `<w:p><w:r><w:t>${line}</w:t></w:r></w:p>`).join('')}</w:body></w:document>`);
  return zip.generateAsync({ type: 'nodebuffer' });
}

describe('resume save with mocked storage', () => {
  const findUnique = jest.fn<(...args: unknown[]) => Promise<unknown>>();
  const upsert = jest.fn<(...args: unknown[]) => Promise<unknown>>();
  const findImport = jest.fn<(...args: unknown[]) => Promise<unknown>>();
  const prisma = {
    userResume: { findUnique, upsert },
    resumeImport: { findFirst: findImport },
  } as unknown as PrismaService;

  beforeEach(() => {
    jest.clearAllMocks();
    findUnique.mockResolvedValue(null);
    findImport.mockResolvedValue(null);
    upsert.mockResolvedValue({
      fileName: 'resume', contentType: 'text/plain', sizeBytes: 100,
      uploadedAt: new Date('2026-01-01'), scanStatus: 'pending',
    });
  });

  it('extracts, parses and stores a synthetic DOCX resume', async () => {
    const buffer = await docx();
    const file: UploadedResume = {
      buffer, originalname: 'cv.docx', mimetype: 'application/octet-stream', size: buffer.length,
    };
    const result = await new ResumeService(prisma).save('test-user', file);
    expect(result.fields.education[0]).toMatchObject({ institution: 'PSG College of Technology', startYear: 2017 });
    expect(result.fields.experience[0]).toMatchObject({ title: 'Software Engineer', organisation: 'Infosys' });
    expect(result.fields.skills).toEqual(['Java', 'SQL', 'AWS']);
    expect(result.importMeta.evidence).toBeNull();
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: 'test-user' },
      create: expect.objectContaining({ scanStatus: 'pending', sizeBytes: buffer.length }),
    }));
  });

  it('flows extracted annotation links into parsed fields and evidence', async () => {
    const buffer = Buffer.from('resume');
    const extractor: ResumeTextExtractor = {
      extract: async () => ({
        text: 'Jaison\nLinkedIn\nSKILLS\nTypeScript',
        kind: 'pdf',
        links: { linkedin: 'https://www.linkedin.com/in/jaison-abishek-19215b220/' },
      }),
    };
    const result = await new ResumeService(prisma, undefined, extractor).save('test-user', {
      buffer, originalname: 'cv.pdf', mimetype: 'application/pdf', size: buffer.length,
    });
    expect(result.fields.linkedin).toBe('https://www.linkedin.com/in/jaison-abishek-19215b220/');
    expect(result.importMeta.evidence).toEqual({
      annotationLinks: { linkedin: 'https://www.linkedin.com/in/jaison-abishek-19215b220/' },
    });
  });

  it('does not store or replace a resume if the processor is unavailable', async () => {
    const extractor: ResumeTextExtractor = {
      extract: async () => { throw new ServiceUnavailableException('Reading resumes is unavailable right now.'); },
    };
    const buffer = Buffer.from('synthetic resume');
    await expect(new ResumeService(prisma, undefined, extractor).save('test-user', {
      buffer, originalname: 'cv.txt', mimetype: 'text/plain', size: buffer.length,
    })).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(findUnique).not.toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();
  });
});
