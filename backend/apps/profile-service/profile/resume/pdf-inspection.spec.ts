import { describe, expect, it } from '@jest/globals';
import { deflateSync } from 'node:zlib';
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFRef, PDFString } from 'pdf-lib';

import { findPdfGuardMarkers } from '../../../media-service/media/upload-guard';
import { inspectPdfStructure, PdfInspectionError } from './pdf-inspection';
import { extractResumeText, inspectResume, RESUME_MESSAGES, type UploadedResume } from './resume-text';

async function pdf(
  configure: (document: PDFDocument) => void = () => undefined,
  useObjectStreams = true,
): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  document.addPage().drawText('Resume: JavaScript developer');
  configure(document);
  return document.save({ useObjectStreams });
}

const upload = (bytes: Uint8Array): UploadedResume => ({
  buffer: Buffer.from(bytes),
  originalname: 'resume.pdf',
  mimetype: 'application/pdf',
  size: bytes.length,
});

function pdfWithRawCatalogEntry(entry: string): Buffer {
  const objects = [
    `<< /Type /Catalog /Pages 2 0 R ${entry} >>`,
    '<< /Type /Pages /Kids [] /Count 0 >>',
  ];
  let content = '%PDF-1.7\n';
  const offsets = objects.map((object, index) => {
    const offset = Buffer.byteLength(content);
    content += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = Buffer.byteLength(content);
  content += 'xref\n0 3\n0000000000 65535 f \n';
  for (const offset of offsets) content += `${String(offset).padStart(10, '0')} 00000 n \n`;
  content += `trailer\n<< /Size 3 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(content);
}

function pdfWithCompressedDuplicateAction(): Buffer {
  const action = deflateSync(Buffer.from('4 0 << /S /Launch /S /GoTo /D (Introduction) >>'));
  const parts: Buffer[] = [Buffer.from('%PDF-1.7\n')];
  const offsets = [0];
  let length = parts[0].length;
  const append = (part: Buffer) => { parts.push(part); length += part.length; };
  const object = (number: number, body: Buffer) => {
    offsets[number] = length;
    append(Buffer.from(`${number} 0 obj\n`));
    append(body);
    append(Buffer.from('\nendobj\n'));
  };
  object(1, Buffer.from('<< /Type /Catalog /Pages 2 0 R /OpenAction 4 0 R >>'));
  object(2, Buffer.from('<< /Type /Pages /Kids [] /Count 0 >>'));
  object(3, Buffer.concat([
    Buffer.from(`<< /Type /ObjStm /N 1 /First 4 /Length ${action.length} /Filter /FlateDecode >>\nstream\n`),
    action,
    Buffer.from('\nendstream'),
  ]));
  const xrefOffset = length;
  const xref = Buffer.alloc(6 * 7);
  const entry = (index: number, type: number, field1: number, field2: number) => {
    xref.writeUInt8(type, index * 7);
    xref.writeUInt32BE(field1, index * 7 + 1);
    xref.writeUInt16BE(field2, index * 7 + 5);
  };
  entry(0, 0, 0, 65535);
  for (const index of [1, 2, 3]) entry(index, 1, offsets[index], 0);
  entry(4, 2, 3, 0);
  entry(5, 1, xrefOffset, 0);
  object(5, Buffer.concat([
    Buffer.from(`<< /Type /XRef /Size 6 /Root 1 0 R /W [1 4 2] /Length ${xref.length} >>\nstream\n`),
    xref,
    Buffer.from('\nendstream'),
  ]));
  append(Buffer.from(`startxref\n${xrefOffset}\n%%EOF`));
  return Buffer.concat(parts);
}

function pdfWithIncrementalCatalog(base: Buffer, entry: string): Buffer {
  const previous = /startxref\n(\d+)\n%%EOF$/.exec(base.toString('latin1'));
  if (!previous) throw new Error('Missing original cross-reference offset');
  const prefix = Buffer.concat([base, Buffer.from('\n')]);
  const object = Buffer.from(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R ${entry} >>\nendobj\n`);
  const xref = prefix.length + object.length;
  return Buffer.concat([
    prefix,
    object,
    Buffer.from(
      `xref\n1 1\n${String(prefix.length).padStart(10, '0')} 00000 n \n` +
      `trailer\n<< /Size 3 /Root 1 0 R /Prev ${previous[1]} >>\nstartxref\n${xref}\n%%EOF`,
    ),
  ]);
}

function addMailLink(document: PDFDocument, uri: string, indirect: boolean): PDFDict {
  const action = document.context.obj({
    Type: 'Action',
    S: 'URI',
    URI: PDFString.of(uri),
  });
  const annotation = document.context.obj({
    Type: 'Annot',
    Subtype: 'Link',
    Rect: [0, 0, 100, 20],
    A: indirect ? document.context.register(action) : action,
  });
  const entry = indirect ? document.context.register(annotation) : annotation;
  document.getPage(0).node.set(PDFName.of('Annots'), document.context.obj([entry]));
  return action;
}

async function expectReason(bytes: Uint8Array, reason: PdfInspectionError['reason']) {
  await expect(inspectPdfStructure(bytes)).rejects.toMatchObject({ reason });
}

describe('PDF structural inspection', () => {
  it('accepts ordinary text, a benign form and normal navigation', async () => {
    const bytes = await pdf((document) => {
      const field = document.getForm().createTextField('name');
      field.addToPage(document.getPage(0));
      field.setText('JavaScript developer');
      document.catalog.set(PDFName.of('OpenAction'), document.context.obj([document.getPage(0).ref, 'Fit']));
      document.getPage(0).node.set(PDFName.of('A'), document.context.obj({
        S: 'URI',
        URI: PDFString.of('https://example.test/portfolio'),
      }));
    });

    await expect(inspectPdfStructure(bytes)).resolves.toBeUndefined();
  });

  it.each(['JavaScript', 'Launch', 'GoToR', 'UnrecognizedAction'])(
    'rejects an %s action even inside a compressed object stream',
    async (kind) => {
      const bytes = await pdf((document) => {
        const action = document.context.register(document.context.obj({ S: kind }));
        document.catalog.set(PDFName.of('OpenAction'), action);
      });
      expect(Buffer.from(bytes).includes(Buffer.from(`/${kind}`))).toBe(false);
      await expectReason(bytes, 'unsafe');
    },
  );

  it('rejects actions attached to a page and chained actions', async () => {
    const pageAction = await pdf((document) => {
      document.getPage(0).node.set(PDFName.of('A'), document.context.obj({ S: 'Launch' }));
    });
    const chained = await pdf((document) => {
      document.catalog.set(PDFName.of('OpenAction'), document.context.obj({
        S: 'GoTo',
        Next: { S: 'JavaScript' },
      }));
    });
    await expectReason(pageAction, 'unsafe');
    await expectReason(chained, 'unsafe');
  });

  it.each(['AA', 'XFA', 'EmbeddedFiles', 'EF', 'AF', 'RichMediaContent'])(
    'rejects the %s structure',
    async (key) => {
      const bytes = await pdf((document) => {
        document.catalog.set(PDFName.of(key), document.context.obj({}));
      });
      await expectReason(bytes, 'unsafe');
    },
  );

  it('rejects PostScript XObjects', async () => {
    const bytes = await pdf((document) => {
      document.catalog.set(PDFName.of('Other'), document.context.obj({ Type: 'XObject', Subtype: 'PS' }));
    });
    await expectReason(bytes, 'unsafe');
  });

  it('rejects unsafe URI actions while allowing https links', async () => {
    const bytes = await pdf((document) => {
      document.getPage(0).node.set(PDFName.of('A'), document.context.obj({
        S: 'URI',
        URI: PDFString.of('javascript:void(0)'),
      }));
    });
    await expectReason(bytes, 'unsafe');
  });

  it.each([false, true])('accepts a plain clickable mailto link with indirect objects: %s', async (indirect) => {
    const bytes = await pdf((document) => {
      addMailLink(document, 'mailto:resume+jobs@example.test', indirect);
    });
    await expect(inspectPdfStructure(bytes)).resolves.toBeUndefined();
  });

  it.each([
    'mailto:person@example.test?subject=hello',
    'mailto:person@example.test#fragment',
    'mailto:person%40example.test',
    'mailto:person@example.test%0Abcc:other@example.test',
    'mailto:person@example.test,other@example.test',
    'mailto:person..name@example.test',
    'mailto:person@-example.test',
    'mailto:person@example.test\n',
    'mailto:person@localhost',
  ])('rejects mailto links with unsafe or ambiguous address shapes', async (uri) => {
    const bytes = await pdf((document) => { addMailLink(document, uri, true); });
    await expectReason(bytes, 'unsafe');
  });

  it('rejects mailto actions on page, detached annotation and OpenAction', async () => {
    const pageAction = await pdf((document) => {
      document.getPage(0).node.set(PDFName.of('A'), document.context.obj({
        S: 'URI', URI: PDFString.of('mailto:person@example.test'),
      }));
    });
    const detached = await pdf((document) => {
      document.context.register(document.context.obj({
        Type: 'Annot', Subtype: 'Link',
        A: { Type: 'Action', S: 'URI', URI: PDFString.of('mailto:person@example.test') },
      }));
    });
    const openAction = await pdf((document) => {
      const action = addMailLink(document, 'mailto:person@example.test', true);
      document.catalog.set(PDFName.of('OpenAction'), action);
    });
    await expectReason(pageAction, 'unsafe');
    await expectReason(detached, 'unsafe');
    await expectReason(openAction, 'unsafe');
  });

  it('rejects mailto actions shared with non-link contexts or chained to another action', async () => {
    const shared = await pdf((document) => {
      const action = addMailLink(document, 'mailto:person@example.test', true);
      document.getPage(0).node.set(PDFName.of('A'), action);
    });
    const chained = await pdf((document) => {
      const action = addMailLink(document, 'mailto:person@example.test', true);
      action.set(PDFName.of('Next'), document.context.obj({ S: 'JavaScript' }));
    });
    const additional = await pdf((document) => {
      addMailLink(document, 'mailto:person@example.test', true);
      document.getPage(0).node.set(PDFName.of('AA'), document.context.obj({}));
    });
    await expectReason(shared, 'unsafe');
    await expectReason(chained, 'unsafe');
    await expectReason(additional, 'unsafe');
  });

  it('rejects oversized or malformed page annotation arrays', async () => {
    const malformed = await pdf((document) => {
      addMailLink(document, 'mailto:person@example.test', true);
      document.getPage(0).node.set(PDFName.of('Annots'), PDFString.of('not an array'));
    });
    const oversized = await pdf((document) => {
      addMailLink(document, 'mailto:person@example.test', true);
      const annots = document.getPage(0).node.get(PDFName.of('Annots')) as PDFArray;
      const first = annots.get(0);
      document.getPage(0).node.set(
        PDFName.of('Annots'),
        document.context.obj(Array.from({ length: 50_001 }, () => first)),
      );
    });
    await expectReason(malformed, 'ambiguous');
    await expectReason(oversized, 'limit');
  });

  it('rejects GoTo actions without a destination', async () => {
    const bytes = await pdf((document) => {
      document.catalog.set(PDFName.of('OpenAction'), document.context.obj({ S: 'GoTo' }));
    });
    await expectReason(bytes, 'ambiguous');
  });

  it.each([
    ['name', () => PDFName.of('Introduction')],
    ['string', () => PDFString.of('Introduction')],
    ['hex string', () => PDFHexString.fromText('Introduction')],
  ])('accepts a named OpenAction destination as a %s', async (_label, destination) => {
    const bytes = await pdf((document) => {
      document.catalog.set(PDFName.of('OpenAction'), destination());
    });
    await expect(inspectPdfStructure(bytes)).resolves.toBeUndefined();
  });

  it('accepts local GoTo actions with a named or explicit page destination', async () => {
    for (const explicit of [false, true]) {
      const bytes = await pdf((document) => {
        const destination = explicit
          ? document.context.obj([document.getPage(0).ref, 'XYZ', null, 720, null])
          : PDFString.of('Introduction');
        const action = document.context.register(document.context.obj({ S: 'GoTo', D: destination }));
        document.catalog.set(PDFName.of('OpenAction'), action);
      }, false);
      await expect(inspectPdfStructure(bytes)).resolves.toBeUndefined();
    }
  });

  it.each([
    ['empty array', (document: PDFDocument) => document.context.obj([])],
    ['invalid page reference', (document: PDFDocument) => document.context.obj([PDFRef.of(9999), 'Fit'])],
    ['unknown fit mode', (document: PDFDocument) => document.context.obj([document.getPage(0).ref, 'Unknown'])],
    ['missing coordinates', (document: PDFDocument) => document.context.obj([document.getPage(0).ref, 'XYZ'])],
    ['invalid coordinate', (document: PDFDocument) => document.context.obj([document.getPage(0).ref, 'FitH', true])],
  ])('rejects a GoTo action with %s', async (_label, destination) => {
    const bytes = await pdf((document) => {
      document.catalog.set(PDFName.of('OpenAction'), document.context.obj({ S: 'GoTo', D: destination(document) }));
    });
    await expectReason(bytes, 'ambiguous');
  });

  it('rejects chained GoTo and URI actions on OpenAction', async () => {
    const chained = await pdf((document) => {
      document.catalog.set(PDFName.of('OpenAction'), document.context.obj({
        S: 'GoTo', D: [document.getPage(0).ref, 'Fit'], Next: { S: 'JavaScript' },
      }));
    });
    const uri = await pdf((document) => {
      document.catalog.set(PDFName.of('OpenAction'), document.context.obj({
        S: 'URI', URI: PDFString.of('https://example.test/'),
      }));
    });
    await expectReason(chained, 'unsafe');
    await expectReason(uri, 'unsafe');
  });

  it('rejects ambiguous names and unresolved references', async () => {
    const name = await pdf((document) => {
      document.catalog.set(PDFName.of('Suspicious#4aName'), document.context.obj(true));
    });
    const reference = await pdf((document) => {
      document.catalog.set(PDFName.of('Missing'), PDFRef.of(9999));
    });
    await expectReason(name, 'ambiguous');
    await expectReason(reference, 'ambiguous');
  });

  it('fails closed on a non-name action subtype in an untyped dictionary', async () => {
    const bytes = pdfWithRawCatalogEntry('/Other << /S 1 >>');
    await expectReason(bytes, 'ambiguous');
  });

  it('rejects lowercase and uppercase escaped security-sensitive names', async () => {
    const lowercase = pdfWithRawCatalogEntry('/#4aS (data)');
    const uppercase = pdfWithRawCatalogEntry('/#4AS (data)');
    expect(lowercase.includes(Buffer.from('/JS'))).toBe(false);
    await expectReason(lowercase, 'ambiguous');
    await expectReason(uppercase, 'unsafe');
  });

  it('rejects encrypted PDFs', async () => {
    const bytes = await pdf((document) => {
      document.context.trailerInfo.Encrypt = document.context.register(
        document.context.obj({ Filter: 'Standard' }),
      );
    }, false);
    await expectReason(bytes, 'unreadable');
  });

  it('rejects PDFs with too many indirect objects', async () => {
    const bytes = await pdf((document) => {
      for (let index = 0; index < 10_000; index += 1) {
        document.context.register(document.context.obj(index));
      }
    }, false);
    await expectReason(bytes, 'limit');
  });

  it('rejects unreadable PDFs and documents exceeding the depth limit', async () => {
    await expectReason(Buffer.from('%PDF-1.7\nnot a PDF'), 'unreadable');
    const deep = await pdf((document) => {
      let nested: PDFArray = document.context.obj([]);
      for (let index = 0; index < 70; index += 1) {
        nested = document.context.obj([nested]);
      }
      document.catalog.set(PDFName.of('Nested'), nested);
    }, false);
    await expectReason(deep, 'limit');
  });

  it('accepts a fillable resume at the raw-byte guard', async () => {
    const bytes = await pdf((document) => {
      document.getForm().createTextField('name').addToPage(document.getPage(0));
    }, false);
    expect(Buffer.from(bytes).includes(Buffer.from('/AcroForm'))).toBe(true);
    await expect(inspectPdfStructure(bytes)).resolves.toBeUndefined();
    await expect(inspectResume(upload(bytes))).resolves.toBe('pdf');
  });

  it('refuses a compressed action with duplicate keys as unverifiable (structure, not content)', async () => {
    const bytes = pdfWithCompressedDuplicateAction();
    expect(bytes.includes(Buffer.from('/Launch'))).toBe(false);
    const document = await PDFDocument.load(bytes, { throwOnInvalidObject: true });
    expect(document.context.lookup(document.catalog.get(PDFName.of('OpenAction')))).toBeInstanceOf(PDFDict);
    await expect(inspectResume(upload(bytes))).resolves.toBe('pdf');
    await expect(extractResumeText(upload(bytes))).rejects.toMatchObject({
      status: 400,
      message: RESUME_MESSAGES.PDF_UNVERIFIABLE,
    });
  });

  it('refuses duplicate catalog keys as unverifiable; an earlier revision\'s action is left to the scan', async () => {
    const duplicate = pdfWithRawCatalogEntry(
      '/OpenAction << /S /Launch >> /OpenAction (Introduction)',
    );
    const incremental = pdfWithIncrementalCatalog(
      pdfWithRawCatalogEntry('/OpenAction << /S /Launch >>'),
      '/OpenAction (Introduction)',
    );
    for (const bytes of [duplicate, incremental]) {
      await expect(inspectResume(upload(bytes))).resolves.toBe('pdf');
    }
    await expect(extractResumeText(upload(duplicate))).rejects.toMatchObject({
      status: 400,
      message: RESUME_MESSAGES.PDF_UNVERIFIABLE,
    });
  });

  it('documents that duplicate keys can hide a remote action from both raw markers and pdf-lib', async () => {
    const bytes = pdfWithRawCatalogEntry(
      '/A << /S /GoToR /F (remote.pdf) /S /GoTo /D (Introduction) >>',
    );
    expect(findPdfGuardMarkers(bytes)).toEqual([]);
    const document = await PDFDocument.load(bytes, { throwOnInvalidObject: true });
    const action = document.context.lookup(document.catalog.get(PDFName.of('A')));
    expect(action).toBeInstanceOf(PDFDict);
    if (!(action instanceof PDFDict)) throw new Error('Expected an action dictionary');
    expect(action.get(PDFName.of('S'))).toEqual(PDFName.of('GoTo'));
    // The byte-level syntax check refuses the duplicate /S before any parser
    // picks one of the two.
    await expect(extractResumeText(upload(bytes))).rejects.toMatchObject({
      status: 400,
      message: RESUME_MESSAGES.PDF_UNVERIFIABLE,
    });
  });

  it('accepts a resume whose text mentions /JavaScript and /JS', async () => {
    const bytes = await pdf((document) => {
      document.catalog.set(PDFName.of('Comment'), PDFString.of('Worked with /JavaScript and /JS'));
    }, false);
    await expect(inspectPdfStructure(bytes)).resolves.toBeUndefined();
    await expect(inspectResume(upload(bytes))).resolves.toBe('pdf');
  });
});
