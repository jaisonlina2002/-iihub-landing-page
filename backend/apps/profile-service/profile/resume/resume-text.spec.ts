import { describe, expect, it } from '@jest/globals';
import JSZip from 'jszip';

import { parseResumeText } from './resume-parser';
import { extractResumeText, RESUME_MESSAGES, RESUME_UPLOAD, type UploadedResume } from './resume-text';

/** A tiny but valid one-page PDF with one line of text per entry. */
function buildPdf(lines: string[]): Buffer {
  const content =
    'BT /F1 12 Tf 72 720 Td ' +
    lines
      .map((line, index) => `${index === 0 ? '' : '0 -16 Td '}(${line.replace(/[()\\]/g, '')}) Tj`)
      .join(' ') +
    ' ET';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((body, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.forEach((offset) => {
    pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  });
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(pdf, 'latin1');
}

/** A minimal valid .docx: a zip with one paragraph per line. */
async function buildDocx(lines: string[]): Promise<Buffer> {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  );
  zip.file(
    '_rels/.rels',
    '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  );
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${lines
      .map((line) => `<w:p><w:r><w:t>${line}</w:t></w:r></w:p>`)
      .join('')}</w:body></w:document>`,
  );
  return zip.generateAsync({ type: 'nodebuffer' });
}

const file = (buffer: Buffer, originalname: string): UploadedResume => ({
  buffer,
  originalname,
  mimetype: 'application/octet-stream',
  size: buffer.length,
});

const RESUME_LINES = [
  'Arjun Kumar',
  'EDUCATION',
  'B.E. Computer Science, PSG College of Technology, 2017 - 2021',
  'EXPERIENCE',
  'Software Engineer, Infosys, Jul 2021 - Dec 2023',
  'SKILLS',
  'Java, SQL, AWS',
];

describe('extractResumeText', () => {
  it('reads a PDF', async () => {
    const { text, kind } = await extractResumeText(file(buildPdf(RESUME_LINES), 'cv.pdf'));
    expect(text).toContain('PSG College of Technology');
    expect(text).toContain('Java, SQL, AWS');
    expect(kind).toBe('pdf');
  });

  it('reads a .docx', async () => {
    const { text, kind } = await extractResumeText(file(await buildDocx(RESUME_LINES), 'cv.docx'));
    expect(text).toContain('PSG College of Technology');
    expect(text).toContain('Software Engineer, Infosys');
    expect(kind).toBe('docx');
  });

  it('reads plain text', async () => {
    const { text, kind } = await extractResumeText(
      file(Buffer.from(RESUME_LINES.join('\n')), 'cv.txt'),
    );
    expect(text).toContain('Java, SQL, AWS');
    expect(kind).toBe('txt');
  });

  it('feeds the parser end to end, from a PDF and from a .docx', async () => {
    for (const upload of [
      file(buildPdf(RESUME_LINES), 'cv.pdf'),
      file(await buildDocx(RESUME_LINES), 'cv.docx'),
    ]) {
      const parsed = parseResumeText((await extractResumeText(upload)).text);
      expect(parsed.education[0]).toMatchObject({ level: 'bachelor', startYear: 2017, endYear: 2021 });
      expect(parsed.experience[0]).toMatchObject({
        title: 'Software Engineer',
        organisation: 'Infosys',
        startMonth: 7,
        endMonth: 12,
      });
      expect(parsed.skills).toEqual(['Java', 'SQL', 'AWS']);
    }
  });

  it('decides by the file contents, not by its name', async () => {
    // A PDF renamed .txt is still read as a PDF.
    const { text, kind } = await extractResumeText(file(buildPdf(RESUME_LINES), 'renamed.txt'));
    expect(text).toContain('PSG College of Technology');
    expect(kind).toBe('pdf');
  });

  it.each([
    ['no file', undefined, RESUME_MESSAGES.MISSING],
    ['an empty file', file(Buffer.alloc(0), 'cv.pdf'), RESUME_MESSAGES.EMPTY],
    ['an image', file(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), 'cv.png'), RESUME_MESSAGES.UNSUPPORTED],
    ['a legacy .doc (OLE header)', file(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]), 'cv.doc'), RESUME_MESSAGES.UNSUPPORTED],
    ['a zip that is not a .docx', file(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0]), 'cv.zip'), RESUME_MESSAGES.UNSUPPORTED],
    ['binary data named .txt', file(Buffer.from([0x68, 0x69, 0x00, 0x01, 0x02]), 'cv.txt'), RESUME_MESSAGES.UNSUPPORTED],
  ])('refuses %s', async (_label, upload, message) => {
    await expect(extractResumeText(upload)).rejects.toMatchObject({
      status: 400,
      message,
    });
  });

  it('refuses a PDF that carries an OpenAction', async () => {
    const evil = Buffer.concat([buildPdf(RESUME_LINES), Buffer.from('/OpenAction (attack)')]);
    await expect(extractResumeText(file(evil, 'cv.pdf'))).rejects.toMatchObject({
      status: 400,
      message: RESUME_MESSAGES.UNSAFE_CONTENT,
    });
  });

  it('refuses a file larger than the allowance', async () => {
    const big = Buffer.alloc(RESUME_UPLOAD.MAX_BYTES + 1, 0x41);
    await expect(extractResumeText(file(big, 'cv.txt'))).rejects.toMatchObject({ status: 413 });
  });

  it('says so when a PDF is corrupt or has no text', async () => {
    await expect(
      extractResumeText(file(Buffer.from('%PDF-1.4\nthis is not really a pdf'), 'cv.pdf')),
    ).rejects.toMatchObject({ status: 400 });
    await expect(extractResumeText(file(Buffer.from('   \n  \n'), 'cv.txt'))).rejects.toMatchObject({
      status: 400,
      message: RESUME_MESSAGES.NO_TEXT,
    });
  });
});
