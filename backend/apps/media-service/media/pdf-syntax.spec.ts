import { describe, expect, it } from '@jest/globals';
import { deflateSync } from 'node:zlib';
import { PDFDocument, PDFName } from 'pdf-lib';

import { inspectPdfSyntax, parsePdfSyntax, PdfSyntaxError } from './pdf-syntax';
import { ATTACHMENT_GUARD_RULES, RESUME_GUARD_RULES, UploadGuard } from './upload-guard';

/**
 * Builds a PDF from object bodies. `plain` objects are written in the file;
 * `packed` objects go into one Flate object stream, and the file then uses a
 * cross-reference stream. Object 1 is the catalog, 2 the page tree, 3 a page.
 */
function buildPdf(options: {
  catalog?: string;
  page?: string;
  plain?: Record<number, string | Buffer>;
  packed?: Record<number, string>;
  trailer?: string;
} = {}): Buffer {
  const plain: Record<number, string | Buffer> = {
    1: `<< /Type /Catalog /Pages 2 0 R ${options.catalog ?? ''} >>`,
    2: '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    3: `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] ${options.page ?? ''} >>`,
    ...options.plain,
  };
  const packed = options.packed ?? {};
  const parts: Buffer[] = [Buffer.from('%PDF-1.7\n')];
  let length = parts[0].length;
  const offsets = new Map<number, number>();
  const append = (part: Buffer) => { parts.push(part); length += part.length; };
  const write = (num: number, body: string | Buffer) => {
    offsets.set(num, length);
    append(Buffer.from(`${num} 0 obj\n`));
    append(Buffer.isBuffer(body) ? body : Buffer.from(body, 'latin1'));
    append(Buffer.from('\nendobj\n'));
  };
  for (const [num, body] of Object.entries(plain)) write(Number(num), body);

  const packedNums = Object.keys(packed).map(Number);
  if (packedNums.length === 0) {
    const size = Math.max(...offsets.keys()) + 1;
    const xref = length;
    let table = `xref\n0 ${size}\n0000000000 65535 f \n`;
    for (let num = 1; num < size; num += 1) {
      const offset = offsets.get(num);
      table += offset === undefined ? '0000000000 65535 f \n' : `${String(offset).padStart(10, '0')} 00000 n \n`;
    }
    append(Buffer.from(`${table}trailer\n<< /Size ${size} /Root 1 0 R ${options.trailer ?? ''} >>\nstartxref\n${xref}\n%%EOF`));
    return Buffer.concat(parts);
  }

  const streamNum = Math.max(...offsets.keys(), ...packedNums) + 1;
  let header = '';
  let body = '';
  for (const num of packedNums) {
    header += `${num} ${body.length} `;
    body += `${packed[num]}\n`;
  }
  const data = deflateSync(Buffer.from(header + body, 'latin1'));
  write(streamNum, Buffer.concat([
    Buffer.from(`<< /Type /ObjStm /N ${packedNums.length} /First ${header.length} /Length ${data.length} /Filter /FlateDecode >>\nstream\n`),
    data,
    Buffer.from('\nendstream'),
  ]));
  const xrefNum = streamNum + 1;
  const size = xrefNum + 1;
  const xrefOffset = length;
  offsets.set(xrefNum, xrefOffset);
  const rows = Buffer.alloc(size * 7);
  for (let num = 0; num < size; num += 1) {
    const at = num * 7;
    if (offsets.has(num)) {
      rows.writeUInt8(1, at);
      rows.writeUInt32BE(offsets.get(num)!, at + 1);
    } else if (packedNums.includes(num)) {
      rows.writeUInt8(2, at);
      rows.writeUInt32BE(streamNum, at + 1);
      rows.writeUInt16BE(packedNums.indexOf(num), at + 5);
    } else {
      rows.writeUInt16BE(65535, at + 5);
    }
  }
  write(xrefNum, Buffer.concat([
    Buffer.from(`<< /Type /XRef /Size ${size} /Root 1 0 R /W [1 4 2] /Length ${rows.length} ${options.trailer ?? ''} >>\nstream\n`),
    rows,
    Buffer.from('\nendstream'),
  ]));
  append(Buffer.from(`startxref\n${xrefOffset}\n%%EOF`));
  return Buffer.concat(parts);
}

function appendRevision(base: Buffer, catalog: string): Buffer {
  const previous = /startxref\n(\d+)\n%%EOF$/.exec(base.toString('latin1'));
  if (!previous) throw new Error('missing startxref');
  const prefix = Buffer.concat([base, Buffer.from('\n')]);
  const object = Buffer.from(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R ${catalog} >>\nendobj\n`);
  const xref = prefix.length + object.length;
  return Buffer.concat([
    prefix,
    object,
    Buffer.from(
      `xref\n1 1\n${String(prefix.length).padStart(10, '0')} 00000 n \n` +
      `trailer\n<< /Size 4 /Root 1 0 R /Prev ${previous[1]} >>\nstartxref\n${xref}\n%%EOF`,
    ),
  ]);
}

const reasonOf = (bytes: Buffer): string => {
  try {
    inspectPdfSyntax(bytes);
    return 'ok';
  } catch (error) {
    if (error instanceof PdfSyntaxError) return error.reason;
    throw error;
  }
};

const guardResume = (bytes: Buffer) =>
  new UploadGuard(RESUME_GUARD_RULES).guard({ filename: 'resume.pdf', declaredMime: 'application/pdf', buffer: bytes });

describe('PDF syntax check', () => {
  it('accepts PDFs written by pdf-lib, with and without object streams', async () => {
    for (const useObjectStreams of [true, false]) {
      const document = await PDFDocument.create();
      document.addPage().drawText('Resume');
      document.addPage().drawText('Page two');
      const bytes = Buffer.from(await document.save({ useObjectStreams }));
      expect(reasonOf(bytes)).toBe('ok');
    }
  });

  it.each([
    ['an inline page destination', '/OpenAction [3 0 R /Fit]'],
    ['an XYZ destination with nulls', '/OpenAction [3 0 R /XYZ null 792 null]'],
    ['a named destination', '/OpenAction (summary)'],
    ['an inline local GoTo', '/OpenAction << /S /GoTo /D [3 0 R /Fit] >>'],
    ['an indirect local GoTo', '/OpenAction 4 0 R'],
  ])('accepts an OpenAction that is %s', (_, catalog) => {
    const bytes = buildPdf({ catalog, plain: { 4: '<< /Type /Action /S /GoTo /D [3 0 R /FitH 700] >>' } });
    expect(reasonOf(bytes)).toBe('ok');
  });

  it('accepts a LaTeX-style OpenAction kept in an object stream', () => {
    const bytes = buildPdf({ catalog: '/OpenAction 4 0 R', packed: { 4: '<< /S /GoTo /D [3 0 R /Fit] >>' } });
    expect(reasonOf(bytes)).toBe('ok');
  });

  it.each([
    ['JavaScript', '/OpenAction << /S /JavaScript /JS (app.alert(1)) >>', 'unsafe'],
    ['a launch', '/OpenAction << /S /Launch /F (calc.exe) >>', 'unsafe'],
    ['a remote file', '/OpenAction << /S /GoToR /F (other.pdf) /D [0 /Fit] >>', 'unsafe'],
    ['a URI', '/OpenAction << /S /URI /URI (https://example.com) >>', 'unsafe'],
    ['a named action', '/OpenAction << /S /Named /N /Print >>', 'unsafe'],
    ['a chained action', '/OpenAction << /S /GoTo /D [3 0 R /Fit] /Next << /S /GoTo /D [3 0 R /Fit] >> >>', 'unsafe'],
    ['a GoTo with an extra key', '/OpenAction << /S /GoTo /D [3 0 R /Fit] /SubmitTo (x) >>', 'unsafe'],
    ['a page that is not a page', '/OpenAction [2 0 R /Fit]', 'ambiguous'],
    ['a missing object', '/OpenAction 99 0 R', 'ambiguous'],
    ['a malformed destination', '/OpenAction [3 0 R /Fit 1]', 'ambiguous'],
    ['an unknown view', '/OpenAction [3 0 R /Zoom]', 'ambiguous'],
    ['a number', '/OpenAction 7', 'ambiguous'],
  ])('refuses an OpenAction that is %s', (_, catalog, reason) => {
    expect(reasonOf(buildPdf({ catalog }))).toBe(reason);
  });

  it('refuses an unsafe OpenAction hidden in an object stream', () => {
    const bytes = buildPdf({ catalog: '/OpenAction 4 0 R', packed: { 4: '<< /S /URI /URI (https://example.com) >>' } });
    expect(bytes.includes(Buffer.from('/URI'))).toBe(false);
    expect(reasonOf(bytes)).toBe('unsafe');
  });

  it('refuses duplicate keys in the file and inside object streams', () => {
    expect(reasonOf(buildPdf({ catalog: '/OpenAction [3 0 R /Fit] /OpenAction << /S /URI /URI (https://x.test) >>' }))).toBe('ambiguous');
    expect(reasonOf(buildPdf({ catalog: '/A << /S /GoToR /F (remote.pdf) /S /GoTo /D (x) >>' }))).toBe('ambiguous');
    const packed = buildPdf({ catalog: '/OpenAction 4 0 R', packed: { 4: '<< /S /Launch /S /GoTo /D (Introduction) >>' } });
    expect(reasonOf(packed)).toBe('ambiguous');
  });

  it('refuses escaped names that spell an active feature', () => {
    expect(reasonOf(buildPdf({ packed: { 4: '<< /Type /Action /S /J#61vaScript /J#53 (x) >>' } }))).toBe('unsafe');
    expect(reasonOf(buildPdf({ catalog: '/Names << /#4aavaScript 4 0 R >>', plain: { 4: '<< >>' } }))).toBe('unsafe');
  });

  it('checks every revision, not only the newest one', () => {
    const earlier = buildPdf({ catalog: '/OpenAction << /S /URI /URI (https://example.com) >>' });
    const later = appendRevision(earlier, '/OpenAction [3 0 R /Fit]');
    expect(reasonOf(later)).toBe('unsafe');
    const clean = appendRevision(buildPdf({ catalog: '/OpenAction [3 0 R /Fit]' }), '/OpenAction (summary)');
    expect(reasonOf(clean)).toBe('ok');
  });

  it('refuses a cross-reference that points inside stream data', () => {
    const hidden = '9 0 obj\n<< /S /GoToR /F (x.pdf) >>\nendobj\n';
    const content = `<< /Length ${hidden.length} >>\nstream\n${hidden}\nendstream`;
    const base = buildPdf({ plain: { 4: content } });
    expect(reasonOf(base)).toBe('ok');
    const at = base.indexOf(Buffer.from('9 0 obj'));
    const xref = base.lastIndexOf(Buffer.from('xref'));
    const tampered = Buffer.concat([
      base.subarray(0, xref),
      Buffer.from(`xref\n9 1\n${String(at).padStart(10, '0')} 00000 n \ntrailer\n<< /Size 10 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`),
    ]);
    expect(reasonOf(tampered)).toBe('ambiguous');
  });

  it('refuses a stream whose declared length disagrees with its end', () => {
    const bytes = buildPdf({ plain: { 4: '<< /Length 2 >>\nstream\nabcdef\nendstream' } });
    expect(reasonOf(bytes)).toBe('ambiguous');
    expect(reasonOf(buildPdf({ plain: { 4: '<< /Length 6 >>\nstream\nabcdef\nendstream' } }))).toBe('ok');
  });

  it('refuses encrypted files, external streams and unknown filters', () => {
    expect(reasonOf(buildPdf({ trailer: '/Encrypt << /Filter /Standard >>' }))).toBe('encrypted');
    expect(reasonOf(buildPdf({ plain: { 4: '<< /Length 0 /F (C:\\\\evil.bin) >>\nstream\n\nendstream' } }))).toBe('unsafe');
    expect(reasonOf(buildPdf({ plain: { 4: '<< /Type /ObjStm /N 0 /First 0 /Length 1 /Filter /LZWDecode >>\nstream\nx\nendstream' } }))).toBe('ambiguous');
  });

  it('refuses embedded files, forms, scripts and unsafe links anywhere', () => {
    expect(reasonOf(buildPdf({ catalog: '/AcroForm << /Fields [] >>' }))).toBe('unsafe');
    expect(reasonOf(buildPdf({ catalog: '/Names << /EmbeddedFiles 4 0 R >>', plain: { 4: '<< >>' } }))).toBe('unsafe');
    expect(reasonOf(buildPdf({ page: '/AA << /O 4 0 R >>', plain: { 4: '<< /S /GoTo /D (x) >>' } }))).toBe('unsafe');
    expect(reasonOf(buildPdf({ page: '/Annots [<< /Type /Annot /Subtype /Link /Rect [0 0 1 1] /A << /S /URI /URI (javascript:alert(1)) >> >>]' }))).toBe('unsafe');
    expect(reasonOf(buildPdf({ page: '/Annots [<< /Type /Annot /Subtype /Link /Rect [0 0 1 1] /A << /S /URI /URI (https://github.com/me) >> >>]' }))).toBe('ok');
    expect(reasonOf(buildPdf({ packed: { 4: '<< /Type /Filespec /F (x) >>' } }))).toBe('unsafe');
  });

  it('reads tagged-PDF attribute objects as attributes, not actions', () => {
    expect(reasonOf(buildPdf({ plain: { 4: '<< /Type /StructElem /S /P /A << /O /Layout /Placement /Block >> >>' } }))).toBe('ok');
    expect(reasonOf(buildPdf({ plain: { 4: '<< /S /P /A [<< /O /Layout >> 0 << /O /List /ListNumbering /Disc >> 0] >>' } }))).toBe('ok');
    expect(reasonOf(buildPdf({ plain: { 4: '<< /S /P /A << /O /Layout /S /GoToR /F (x.pdf) >> >>' } }))).toBe('unsafe');
    expect(reasonOf(buildPdf({ plain: { 4: '<< /S /P /A << /S /ResetForm >> >>' } }))).toBe('unsafe');
  });

  it('refuses files it cannot read and enforces its limits', () => {
    expect(reasonOf(Buffer.from('%PDF-1.7\n1 0 obj << /Type /Catalog'))).toBe('ambiguous');
    expect(reasonOf(Buffer.from('not a pdf'))).toBe('unreadable');
    const deep = `${'['.repeat(80)}${']'.repeat(80)}`;
    expect(reasonOf(buildPdf({ plain: { 4: deep } }))).toBe('limit');
  });

  it('keeps the parse model for callers that only need the OpenAction proof', () => {
    const model = parsePdfSyntax(buildPdf({ catalog: '/OpenAction [3 0 R /Fit]' }));
    expect(model.objects.get(1)?.[0]).toMatchObject({ t: 'dict' });
  });
});

describe('upload guard: resume PDF OpenAction', () => {
  it('accepts a resume whose OpenAction only opens a page', async () => {
    const bytes = buildPdf({ catalog: '/OpenAction 4 0 R', packed: { 4: '<< /S /GoTo /D [3 0 R /Fit] >>' } });
    expect(bytes.includes(Buffer.from('/OpenAction'))).toBe(true);
    await expect(guardResume(bytes)).resolves.toMatchObject({ ok: true, kind: 'pdf' });
  });

  it('leaves OpenAction tricks to the later layers: a duplicate key is still refused as ambiguous', async () => {
    const duplicate = buildPdf({ catalog: '/OpenAction [3 0 R /Fit] /OpenAction (x)' });
    const revised = appendRevision(buildPdf({ catalog: '/OpenAction << /S /URI /URI (https://e.test) >>' }), '/OpenAction [3 0 R /Fit]');
    for (const bytes of [duplicate, revised]) {
      // The resume guard no longer refuses on markers (scannerJudgesContent).
      await expect(guardResume(bytes)).resolves.toMatchObject({ ok: true, kind: 'pdf' });
    }
    // Structure is still judged by the syntax check, which inspectResumePdf
    // turns into a refusal: two values for one key is never accepted.
    expect(reasonOf(duplicate)).toBe('ambiguous');
  });

  it('accepts an /OpenAction byte run at the guard; stray bytes after %%EOF stay ambiguous', async () => {
    const commented = Buffer.concat([buildPdf(), Buffer.from('/OpenAction [3 0 R /Fit]')]);
    const inComment = Buffer.from(buildPdf().toString('latin1').replace('%PDF-1.7\n', '%PDF-1.7\n% /OpenAction\n'), 'latin1');
    const streamText = 'BT (x) Tj ET /OpenAction';
    const inStream = buildPdf({ plain: { 4: `<< /Length ${streamText.length} >>\nstream\n${streamText}\nendstream` } });
    for (const bytes of [commented, inComment, inStream]) {
      await expect(guardResume(bytes)).resolves.toMatchObject({ ok: true, kind: 'pdf' });
    }
    // After %%EOF the bytes are a comment: inert to a reader, still refused
    // by the syntax check (structure, not content).
    expect(reasonOf(commented)).toBe('ambiguous');
    // The same file without the stray bytes is fine.
    await expect(guardResume(buildPdf({ catalog: '/OpenAction [3 0 R /Fit]' }))).resolves.toMatchObject({ ok: true });
  });

  it('leaves a resume whose OpenAction opens a web page to the virus scan', async () => {
    const bytes = buildPdf({ catalog: '/OpenAction 4 0 R', packed: { 4: '<< /S /URI /URI (https://example.com) >>' } });
    await expect(guardResume(bytes)).resolves.toMatchObject({ ok: true, kind: 'pdf' });
  });

  it('leaves raw markers in a resume to the virus scan', async () => {
    for (const catalog of ['/OpenAction [3 0 R /Fit] /Names << /JavaScript 4 0 R >>', '/AcroForm << >>']) {
      const result = await guardResume(buildPdf({ catalog, plain: { 4: '<< >>' } }));
      expect(result).toMatchObject({ ok: true, kind: 'pdf' });
    }
  });

  it('leaves a post attachment with an OpenAction to the virus scan', async () => {
    const bytes = buildPdf({ catalog: '/OpenAction [3 0 R /Fit]' });
    const result = await new UploadGuard(ATTACHMENT_GUARD_RULES).guard({
      filename: 'notes.pdf',
      declaredMime: 'application/pdf',
      buffer: bytes,
    });
    expect(result).toMatchObject({ ok: true, kind: 'pdf' });
  });

  it('accepts a resume with no OpenAction without running the proof', async () => {
    const document = await PDFDocument.create();
    document.addPage();
    document.catalog.delete(PDFName.of('OpenAction'));
    await expect(guardResume(Buffer.from(await document.save()))).resolves.toMatchObject({ ok: true });
  });
});
