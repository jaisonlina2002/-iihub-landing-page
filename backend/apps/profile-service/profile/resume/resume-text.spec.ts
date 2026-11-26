import { describe, expect, it } from '@jest/globals';
import JSZip from 'jszip';
import { PDFDocument, PDFName, PDFString, StandardFonts } from 'pdf-lib';

import { parseResumeText } from './resume-parser';
import { extractResumeText, inspectResume, PDF_READ_LIMITS, pdfItemsToText, RESUME_MESSAGES, RESUME_UPLOAD, type UploadedResume } from './resume-text';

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
  it('reads a text PDF that passes every check', async () => {
    const { text, kind } = await extractResumeText(file(buildPdf(RESUME_LINES), 'cv.pdf'));
    expect(kind).toBe('pdf');
    expect(text).toContain('PSG College of Technology');
    expect(text).toContain('Software Engineer, Infosys');
    // One line per visual line, so the parser sees the same shape as a DOCX.
    expect(text.split('\n').map((line) => line.trim())).toContain('SKILLS');
  });

  it('reads the text of every page of a PDF', async () => {
    const document = await PDFDocument.create();
    const font = await document.embedFont(StandardFonts.Helvetica);
    document.addPage().drawText('Page one: EDUCATION', { x: 50, y: 700, font });
    document.addPage().drawText('Page two: SKILLS Rust', { x: 50, y: 700, font });
    const bytes = Buffer.from(await document.save());
    const { text } = await extractResumeText(file(bytes, 'cv.pdf'));
    expect(text).toContain('Page one: EDUCATION');
    expect(text).toContain('Page two: SKILLS Rust');
  });

  it('reads a PDF whose OpenAction only opens its first page (LaTeX / Word style)', async () => {
    const document = await PDFDocument.create();
    const page = document.addPage();
    page.drawText('Opening page resume text', { x: 50, y: 700 });
    document.catalog.set(PDFName.of('OpenAction'), document.context.register(document.context.obj({
      S: 'GoTo', D: [page.ref, PDFName.of('Fit')],
    })));
    for (const useObjectStreams of [true, false]) {
      const bytes = Buffer.from(await document.save({ useObjectStreams }));
      const { text } = await extractResumeText(file(bytes, 'cv.pdf'));
      expect(text).toContain('Opening page resume text');
    }
  });

  it('says a PDF without text has none, instead of filling nothing silently', async () => {
    const document = await PDFDocument.create();
    document.addPage();
    const bytes = Buffer.from(await document.save());
    await expect(extractResumeText(file(bytes, 'cv.pdf'))).rejects.toMatchObject({
      status: 400, message: RESUME_MESSAGES.NO_TEXT,
    });
  });

  it('refuses a PDF longer than the page limit before reading it', async () => {
    const document = await PDFDocument.create();
    for (let index = 0; index <= PDF_READ_LIMITS.MAX_PAGES; index += 1) document.addPage().drawText(`Page ${index}`);
    const bytes = Buffer.from(await document.save());
    await expect(extractResumeText(file(bytes, 'cv.pdf'))).rejects.toMatchObject({
      status: 400, message: RESUME_MESSAGES.PDF_TOO_MANY_PAGES,
    });
  });

  it('refuses a password-protected PDF with a message the person can act on', async () => {
    const base = buildPdf(RESUME_LINES).toString('latin1');
    const encrypted = Buffer.from(base.replace('/Root 1 0 R >>', '/Root 1 0 R /Encrypt << /Filter /Standard /V 1 /R 2 /O <00> /U <00> /P -4 >> >>'), 'latin1');
    await expect(extractResumeText(file(encrypted, 'cv.pdf'))).rejects.toMatchObject({
      status: 400, message: RESUME_MESSAGES.PDF_ENCRYPTED,
    });
  });

  it('captures safe PDF link annotations', async () => {
    const document = await PDFDocument.create();
    const page = document.addPage();
    page.drawText('LinkedIn  GitHub', { x: 50, y: 700 });
    const linkedin = document.context.obj({
      Type: 'Annot', Subtype: 'Link', Rect: [50, 690, 100, 710],
      A: { S: 'URI', URI: PDFString.of('https://www.linkedin.com/in/jaison-abishek-19215b220/') },
    });
    const github = document.context.obj({
      Type: 'Annot', Subtype: 'Link', Rect: [120, 690, 160, 710],
      A: { S: 'URI', URI: PDFString.of('https://github.com/jaisonabishek') },
    });
    page.node.set(PDFName.of('Annots'), document.context.obj([linkedin, github].map((a) => document.context.register(a))));
    const bytes = Buffer.from(await document.save());
    const result = await extractResumeText(file(bytes, 'cv.pdf'));
    expect(result.links).toEqual({
      linkedin: 'https://www.linkedin.com/in/jaison-abishek-19215b220/',
      portfolio: 'https://github.com/jaisonabishek',
    });
  });

  it('turns PDF.js text runs into lines', () => {
    expect(pdfItemsToText([
      { str: 'SKILLS', transform: [1, 0, 0, 1, 72, 700], hasEOL: false },
      { str: 'Java,', transform: [1, 0, 0, 1, 72, 684] },
      { str: ' ', transform: [1, 0, 0, 1, 100, 684] },
      { str: 'SQL', transform: [1, 0, 0, 1, 104, 684], hasEOL: true },
      { str: 'AWS', transform: [1, 0, 0, 1, 72, 668] },
    ])).toBe('SKILLS\nJava, SQL\nAWS');
  });

  it('reads a .docx', async () => {
    const { text, kind } = await extractResumeText(file(await buildDocx(RESUME_LINES), 'cv.docx'));
    expect(text).toContain('PSG College of Technology');
    expect(text).toContain('Software Engineer, Infosys');
    expect(kind).toBe('docx');
  });

  it('extracts paragraphs and text inside DOCX table cells in order', async () => {
    const doc = await JSZip.loadAsync(await buildDocx(['SUMMARY', 'Synthetic summary']));
    doc.file('word/document.xml', '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>SKILLS</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Python</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>SQL</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>');
    const result = await extractResumeText(file(await doc.generateAsync({ type: 'nodebuffer' }), 'cv.docx'));
    expect(result.text).toMatch(/SKILLS[\s\S]*Python[\s\S]*SQL/);
  });

  it('rejects plain text', async () => {
    await expect(extractResumeText(
      file(Buffer.from(RESUME_LINES.join('\n')), 'cv.txt'),
    )).rejects.toMatchObject({ status: 400, message: RESUME_MESSAGES.UNSUPPORTED });
  });

  it('feeds the parser end to end from a .docx', async () => {
    const upload = file(await buildDocx(RESUME_LINES), 'cv.docx');
    const parsed = parseResumeText((await extractResumeText(upload)).text);
    expect(parsed.education[0]).toMatchObject({ level: 'bachelor', startYear: 2017, endYear: 2021 });
    expect(parsed.experience[0]).toMatchObject({
      title: 'Software Engineer',
      organisation: 'Infosys',
      startMonth: 7,
      endMonth: 12,
    });
    expect(parsed.skills).toEqual(['Java', 'SQL', 'AWS']);
  });

  it('rejects a PDF with the wrong extension', async () => {
    await expect(extractResumeText(file(buildPdf(RESUME_LINES), 'renamed.txt'))).rejects.toMatchObject({
      status: 400,
      message: RESUME_MESSAGES.UNSUPPORTED,
    });
  });

  it('rejects a mismatched declared MIME type', async () => {
    const upload = file(await buildDocx(RESUME_LINES), 'cv.docx');
    upload.mimetype = 'image/png';
    await expect(extractResumeText(upload)).rejects.toMatchObject({
      status: 400, message: RESUME_MESSAGES.UNSUPPORTED,
    });
  });

  it('rejects a disguised image and an unsafe filename', async () => {
    await expect(extractResumeText(file(Buffer.from([0x89, 0x50, 0x4e, 0x47]), 'cv.docx')))
      .rejects.toMatchObject({ status: 400, message: RESUME_MESSAGES.UNSUPPORTED });
    await expect(extractResumeText(file(await buildDocx(RESUME_LINES), '../cv.docx')))
      .rejects.toMatchObject({ status: 400, message: RESUME_MESSAGES.UNSUPPORTED });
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

  it.each([
    ['<?php', 'php'],
    ['<script', 'script-tag'],
    ['/JavaScript', 'javascript'],
    ['/JS', 'js'],
    ['/Launch', 'launch'],
    ['/OpenAction', 'open-action'],
    ['/AcroForm', 'acroform'],
  ])('identifies the rejecting raw PDF marker %s without exposing file contents', async (marker, label) => {
    const bytes = Buffer.concat([buildPdf(RESUME_LINES), Buffer.from(marker)]);
    await expect(inspectResume(file(bytes, 'cv.pdf'))).rejects.toMatchObject({
      message: RESUME_MESSAGES.UNSAFE_CONTENT,
      pdfMarker: label,
    });
  });

  it('rejects compressed malicious actions before text extraction', async () => {
    const document = await PDFDocument.create();
    document.addPage().drawText('A normal resume');
    document.catalog.set(PDFName.of('OpenAction'), document.context.obj({
      S: 'Launch', F: PDFString.of('untrusted'),
    }));
    const bytes = Buffer.from(await document.save({ useObjectStreams: true }));
    expect(bytes.includes(Buffer.from('/Launch'))).toBe(false);
    expect(bytes.includes(Buffer.from('/OpenAction'))).toBe(false);
    await expect(extractResumeText(file(bytes, 'cv.pdf'))).rejects.toMatchObject({
      status: 400, message: RESUME_MESSAGES.UNSAFE_CONTENT,
    });
  });

  it('rejects a compressed JavaScript action before text extraction', async () => {
    const document = await PDFDocument.create();
    document.addPage().drawText('Synthetic resume');
    document.catalog.set(PDFName.of('OpenAction'), document.context.obj({
      S: 'JavaScript', JS: PDFString.of('app.alert(1)'),
    }));
    const bytes = Buffer.from(await document.save({ useObjectStreams: true }));
    expect(bytes.includes(Buffer.from('/JavaScript'))).toBe(false);
    expect(bytes.includes(Buffer.from('/JS'))).toBe(false);
    await expect(extractResumeText(file(bytes, 'cv.pdf'))).rejects.toMatchObject({
      status: 400, message: RESUME_MESSAGES.UNSAFE_CONTENT,
    });
  });

  it.each(['form', 'destination'] as const)(
    'documents the raw-guard false positive for a benign uncompressed %s',
    async (feature) => {
      const document = await PDFDocument.create();
      const page = document.addPage();
      page.drawText('Synthetic resume');
      if (feature === 'form') document.getForm().createTextField('field').addToPage(page);
      else document.catalog.set(PDFName.of('OpenAction'), PDFString.of('Introduction'));
      const bytes = Buffer.from(await document.save({ useObjectStreams: false }));
      if (feature === 'form') {
        await expect(inspectResume(file(bytes, 'cv.pdf'))).rejects.toMatchObject({
          message: RESUME_MESSAGES.UNSAFE_CONTENT,
          pdfMarker: 'acroform',
        });
      } else {
        // A named destination is proven local by the byte-level syntax check,
        // so the raw /OpenAction marker no longer refuses it.
        await expect(inspectResume(file(bytes, 'cv.pdf'))).resolves.toBe('pdf');
      }
    },
  );

  it('refuses a form hidden in an object stream, which the raw guard cannot see', async () => {
    const document = await PDFDocument.create();
    const page = document.addPage();
    page.drawText('Resume: JavaScript developer');
    document.getForm().createTextField('name').addToPage(page);
    document.catalog.set(PDFName.of('OpenAction'), PDFString.of('Introduction'));
    const bytes = Buffer.from(await document.save({ useObjectStreams: true }));
    expect(bytes.includes(Buffer.from('/AcroForm'))).toBe(false);
    expect(bytes.includes(Buffer.from('/OpenAction'))).toBe(false);
    await expect(extractResumeText(file(bytes, 'cv.pdf'))).rejects.toMatchObject({
      status: 400,
      message: RESUME_MESSAGES.UNSAFE_CONTENT,
    });
  });

  it('clearly refuses a PDF that cannot be structurally inspected', async () => {
    await expect(extractResumeText(file(Buffer.from('%PDF-1.7\nnot a real PDF'), 'cv.pdf')))
      .rejects.toMatchObject({ status: 400, message: RESUME_MESSAGES.PDF_UNVERIFIABLE });
  });

  it('refuses a file larger than the allowance', async () => {
    const big = Buffer.alloc(RESUME_UPLOAD.MAX_BYTES + 1, 0x41);
    await expect(extractResumeText(file(big, 'cv.txt'))).rejects.toMatchObject({ status: 413 });
    const dishonest = file(big, 'cv.docx');
    dishonest.size = 1;
    await expect(extractResumeText(dishonest)).rejects.toMatchObject({ status: 413 });
  });

  it('says so when a PDF is corrupt or has no text', async () => {
    await expect(
      extractResumeText(file(Buffer.from('%PDF-1.4\nthis is not really a pdf'), 'cv.pdf')),
    ).rejects.toMatchObject({ status: 400 });
  });
});
