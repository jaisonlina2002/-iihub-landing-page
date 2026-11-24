import { resolve } from 'node:path';
import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';

import { processResumeInChild } from './resume-process';
import { RESUME_MESSAGES, type UploadedResume } from '../../profile-service/profile/resume/resume-text';

const fixture = resolve('apps/media-service/media-processor/resume-process.fixture.cjs');
const child = resolve('apps/media-service/media-processor/resume-child.ts');
const preload = resolve('apps/media-service/media-processor/resume-process.test-loader.cjs');
const upload = (originalname: string, text = 'Resume text'): UploadedResume => {
  const buffer = Buffer.from(text);
  return { buffer, originalname, mimetype: 'text/plain', size: buffer.length };
};

describe('isolated resume child', () => {
  it('rejects a text resume in a separate process', async () => {
    await expect(processResumeInChild(upload('cv.txt'), {
      script: child,
      execArgv: ['--require', preload],
    })).rejects.toMatchObject({ status: 400, message: RESUME_MESSAGES.UNSUPPORTED });
  });

  it('refuses a synthetic PDF in a separate process while validation is unavailable', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage().drawText('Synthetic resume text');
    const buffer = Buffer.from(await pdf.save());
    await expect(processResumeInChild(
      { buffer, originalname: 'cv.pdf', mimetype: 'application/pdf', size: buffer.length },
      { script: child, execArgv: ['--require', preload] },
    )).rejects.toMatchObject({ status: 400, message: RESUME_MESSAGES.PDF_UNAVAILABLE });
  });

  it('reads a synthetic DOCX in a separate process', async () => {
    const zip = new JSZip();
    zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
    zip.file('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
    zip.file('word/document.xml', '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Synthetic resume text</w:t></w:r></w:p></w:body></w:document>');
    const buffer = await zip.generateAsync({ type: 'nodebuffer' });
    const result = await processResumeInChild(
      { buffer, originalname: 'cv.docx', mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', size: buffer.length },
      { script: child, execArgv: ['--require', preload] },
    );
    expect(result.kind).toBe('docx');
    expect(result.text).toContain('Synthetic resume text');
  });

  it('returns a known refusal from the child', async () => {
    await expect(processResumeInChild(upload('cv.txt', '   '), {
      script: child,
      execArgv: ['--require', preload],
    })).rejects.toMatchObject({ status: 400, message: RESUME_MESSAGES.UNSUPPORTED });
  });

  it('does not pass processor credentials or unrelated environment variables', async () => {
    process.env.RESUME_TEST_SECRET = 'test-only';
    try {
      const result = await processResumeInChild(upload('environment'), { script: fixture });
      const { keys } = JSON.parse(result.text) as { keys: string[] };
      expect(keys.filter((key) => key !== '__CF_USER_TEXT_ENCODING')).toEqual(['NODE_ENV']);
    } finally {
      delete process.env.RESUME_TEST_SECRET;
    }
  });

  it('terminates a stalled child', async () => {
    await expect(processResumeInChild(upload('hang'), {
      script: fixture,
      timeoutMs: 300,
    })).rejects.toThrow('timed out');
  });

  it('terminates a child that exceeds the output limit', async () => {
    await expect(processResumeInChild(upload('oversized'), {
      script: fixture,
    })).rejects.toThrow('output limit exceeded');
  });
});
