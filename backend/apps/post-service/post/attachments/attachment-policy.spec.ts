import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';

import {
  EXE,
  JPG,
  MIME,
  officeFile,
  PDF,
  plainZip,
  PNG,
  SHELL_SCRIPT,
  WEBP,
  zipWith,
} from '../../../../test/support/attachment-fixtures';
import {
  ATTACHMENT_MESSAGES,
  ATTACHMENT_UPLOAD,
  extensionOf,
  type IncomingFile,
  inspectUpload,
  kindForExtension,
  safeDisplayName,
} from './attachment-policy';

describe('attachment policy', () => {
  let dir: string;

  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'iihub-policy-'));
  });

  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  /** Writes the bytes to disk as multer would, and describes them like multer. */
  let counter = 0;
  const upload = async (
    originalname: string,
    mimetype: string,
    content: Buffer,
    size = content.length,
  ): Promise<IncomingFile> => {
    const filePath = path.join(dir, `upload-${++counter}`);
    await writeFile(filePath, content);
    return { originalname, mimetype, size, path: filePath };
  };

  const rejected = async (file: IncomingFile | undefined, message: string) => {
    const attempt = inspectUpload(file);
    await expect(attempt).rejects.toBeInstanceOf(BadRequestException);
    await expect(attempt).rejects.toThrow(message);
  };

  describe('TC_POST_007: accepted types', () => {
    it.each([
      ['report.pdf', MIME.pdf, () => PDF, 'application/pdf'],
      // Browsers that cannot name a PDF declare it as a generic byte stream;
      // the %PDF sniff, not the declaration, decides the type.
      ['report.pdf', 'application/octet-stream', () => PDF, 'application/pdf'],
      ['photo.png', MIME.png, () => PNG, 'image/png'],
      ['photo.jpg', MIME.jpg, () => JPG, 'image/jpeg'],
      ['photo.JPEG', MIME.jpg, () => JPG, 'image/jpeg'],
      ['flyer.webp', MIME.webp, () => WEBP, 'image/webp'],
      ['notes.docx', MIME.docx, () => officeFile('word'), MIME.docx],
      ['deck.pptx', MIME.pptx, () => officeFile('ppt'), MIME.pptx],
      ['sheet.xlsx', MIME.xlsx, () => officeFile('xl'), MIME.xlsx],
      ['bundle.zip', MIME.zip, () => plainZip(), 'application/zip'],
      ['bundle.zip', 'application/x-zip-compressed', () => plainZip(), 'application/zip'],
      ['results.csv', 'text/csv', () => Buffer.from('name,score\nAsha,91\n'), 'text/csv'],
      // Windows browsers declare a CSV with the old Excel type.
      ['results.csv', 'application/vnd.ms-excel', () => Buffer.from('a,b\n1,2\n'), 'text/csv'],
    ])('%s (%s)', async (name, declared, make, storedAs) => {
      const content = await make();
      await expect(inspectUpload(await upload(name, declared, content))).resolves.toEqual({
        kind: expect.any(String),
        fileName: name,
        contentType: storedAs,
        sizeBytes: content.length,
      });
    });

    it('stores the canonical type, not the parameters the client added', async () => {
      const inspected = await inspectUpload(
        await upload('report.pdf', 'Application/PDF; charset=binary', PDF),
      );
      expect(inspected.contentType).toBe('application/pdf');
    });
  });

  describe('CSV files', () => {
    const refusedCsv = async (name: string, declared: string, content: Buffer) => {
      await expect(inspectUpload(await upload(name, declared, content))).rejects.toBeInstanceOf(BadRequestException);
    };

    it('refuses binary content named .csv', async () => {
      await refusedCsv('data.csv', 'text/csv', Buffer.from([0x61, 0x2c, 0x00, 0x62]));
      await refusedCsv('data.csv', 'text/csv', EXE);
    });

    it('accepts a CSV whose cells hold code-like text: the virus scan judges it', async () => {
      for (const text of ['a,b\n<script>alert(1)</script>,2\n', 'a,b\n<?php echo 1; ?>,2\n']) {
        await expect(inspectUpload(await upload('data.csv', 'text/csv', Buffer.from(text)))).resolves.toMatchObject({
          kind: 'csv',
        });
      }
    });

    it('refuses text that is not named .csv', async () => {
      await refusedCsv('data.txt', 'text/plain', Buffer.from('a,b\n1,2\n'));
    });
  });

  describe('refused files', () => {
    it('no file at all', async () => {
      await rejected(undefined, ATTACHMENT_MESSAGES.MISSING);
    });

    it('an empty file', async () => {
      await rejected(await upload('report.pdf', MIME.pdf, Buffer.alloc(0)), ATTACHMENT_MESSAGES.EMPTY);
    });

    it('a file over 50 MB -> 413', async () => {
      const file = await upload('big.pdf', MIME.pdf, PDF, ATTACHMENT_UPLOAD.MAX_BYTES + 1);
      const attempt = inspectUpload(file);
      await expect(attempt).rejects.toBeInstanceOf(PayloadTooLargeException);
      await expect(attempt).rejects.toThrow(ATTACHMENT_MESSAGES.TOO_LARGE);
    });

    it.each([
      ['an executable', 'setup.exe', 'application/x-msdownload', EXE],
      ['a shell script', 'script.sh', 'application/x-sh', SHELL_SCRIPT],
      ['a batch file', 'run.bat', 'application/x-msdos-program', SHELL_SCRIPT],
      ['a double extension ending in .exe', 'report.pdf.exe', MIME.pdf, PDF],
      ['no extension', 'report', MIME.pdf, PDF],
      ['a legacy .doc', 'old.doc', 'application/msword', PDF],
    ])('%s (unsupported extension)', async (_label, name, declared, content) => {
      await rejected(await upload(name, declared, content), ATTACHMENT_MESSAGES.UNSUPPORTED);
    });

    it.each([
      ['an executable type on a .pdf', 'report.pdf', 'application/x-msdownload'],
      ['an image type on a .pdf', 'report.pdf', 'image/png'],
    ])('%s (declared type does not match)', async (_label, name, declared) => {
      await rejected(await upload(name, declared, PDF), ATTACHMENT_MESSAGES.UNSUPPORTED);
    });

    it.each([
      ['an .exe renamed to .pdf', 'report.pdf', MIME.pdf, () => EXE],
      ['a script renamed to .png', 'photo.png', MIME.png, () => SHELL_SCRIPT],
      ['a PNG named .jpg', 'photo.jpg', MIME.jpg, () => PNG],
      ['a spreadsheet named .docx', 'notes.docx', MIME.docx, () => officeFile('xl')],
      ['a plain zip named .pptx', 'deck.pptx', MIME.pptx, () => plainZip()],
      ['a PDF named .zip', 'bundle.zip', MIME.zip, () => PDF],
    ])('%s (content does not match)', async (_label, name, declared, make) => {
      await rejected(await upload(name, declared, await make()), ATTACHMENT_MESSAGES.CONTENT_MISMATCH);
    });

    it.each(['', '   ', '.', '..', '../', 'a/b/..'])('the file name %p', async (name) => {
      await rejected(await upload(name, MIME.pdf, PDF), ATTACHMENT_MESSAGES.BAD_NAME);
    });
  });

  describe('safeDisplayName', () => {
    it.each([
      ['../../etc/passwd.pdf', 'passwd.pdf'],
      ['..\\..\\Windows\\evil.pdf', 'evil.pdf'],
      ['C:\\Users\\me\\Desktop\\report.pdf', 'report.pdf'],
      ['/var/www/report.pdf', 'report.pdf'],
      ['re\u0000po\u001frt\u007f.pdf', 'report.pdf'],
      ['  spaced name.pdf  ', 'spaced name.pdf'],
      ['résumé (final).pdf', 'résumé (final).pdf'],
    ])('%p -> %p', (input, expected) => {
      expect(safeDisplayName(input)).toBe(expected);
    });

    it('caps long names at 255 characters and keeps the extension', () => {
      const name = safeDisplayName(`${'a'.repeat(400)}.pdf`)!;
      expect(name).toHaveLength(255);
      expect(name.endsWith('.pdf')).toBe(true);
    });

    it('caps a name whose "extension" is itself huge', () => {
      expect(safeDisplayName(`x.${'b'.repeat(400)}`)).toHaveLength(255);
    });
  });

  describe('helpers', () => {
    it.each([
      ['report.PDF', 'pdf'],
      ['archive.tar.gz', 'gz'],
      ['.pdf', ''],
      ['noext', ''],
    ])('extensionOf(%p) = %p', (name, ext) => {
      expect(extensionOf(name)).toBe(ext);
    });

    it('maps both jpg and jpeg to one kind, and unknown extensions to null', () => {
      expect(kindForExtension('jpeg')).toBe('jpg');
      expect(kindForExtension('jpg')).toBe('jpg');
      expect(kindForExtension('exe')).toBeNull();
    });

    it('treats an empty ZIP archive as a ZIP but not as an Office file', async () => {
      const empty = Buffer.from([0x50, 0x4b, 0x05, 0x06, ...Array(18).fill(0)]);
      await expect(
        inspectUpload(await upload('bundle.zip', MIME.zip, empty)),
      ).resolves.toMatchObject({ kind: 'zip' });
      await rejected(
        await upload('notes.docx', MIME.docx, empty),
        ATTACHMENT_MESSAGES.CONTENT_MISMATCH,
      );
    });

    it('does not crash on a file shorter than a signature', async () => {
      const tiny = Buffer.from([0x89]);
      await rejected(
        await upload('photo.png', MIME.png, tiny),
        ATTACHMENT_MESSAGES.CONTENT_MISMATCH,
      );
      await rejected(
        await upload('photo.jpg', MIME.jpg, tiny),
        ATTACHMENT_MESSAGES.CONTENT_MISMATCH,
      );
    });
  });

  describe('content that carries attack surface', () => {
    it.each([
      ['PHP code hidden inside a PNG', 'shell.png', MIME.png, () => Buffer.concat([PNG, Buffer.from('<?php system($_GET["c"]); ?>')])],
      ['a script tag hidden inside a JPEG', 'xss.jpg', MIME.jpg, () => Buffer.concat([JPG, Buffer.from('<script>alert(1)</script>')])],
    ])('refuses %s (pictures keep their marker checks)', async (_label, name, declared, make) => {
      await rejected(
        await upload(name, declared, make()),
        ATTACHMENT_MESSAGES.UNSAFE_CONTENT,
      );
    });

    // Documents are refused only when ClamAV finds malware: Word, Chrome and
    // LaTeX add /OpenAction, fillable resumes carry /AcroForm, and a byte
    // search for /JS also matches ordinary font names.
    it.each(['/OpenAction', '/AcroForm', '/JavaScript', '/JS', '/Launch'])(
      'accepts a PDF carrying %s and leaves it to the virus scan',
      async (marker) => {
        await expect(
          inspectUpload(await upload('resume.pdf', MIME.pdf, Buffer.concat([PDF, Buffer.from(`${marker} (x)`)]))),
        ).resolves.toMatchObject({ kind: 'pdf' });
      },
    );

    it('refuses a file that IS an executable, whatever it is named', async () => {
      // The byte signature decides the type, so an executable can never pose
      // as a picture: no allowed family's bytes match it, so it is refused.
      const exe = Buffer.from('MZ\x90\x00\x03\x00\x00\x00\x00\x00\x00\x00\x00');
      await rejected(
        await upload('setup.png', MIME.png, exe),
        ATTACHMENT_MESSAGES.CONTENT_MISMATCH,
      );
    });

    it('takes the MZ run inside a picture as picture data, not a trojan', async () => {
      // The two bytes MZ are ordinary data inside a picture: a whole-file
      // scan for them would refuse every large photo on earth. The refusal
      // above covers the case that matters - a file that really is an
      // executable - because its bytes match no allowed signature.
      await expect(
        inspectUpload(
          await upload('photo.webp', MIME.webp, Buffer.concat([WEBP, Buffer.from('MZ\x90\x00\x03')])),
        ),
      ).resolves.toMatchObject({ kind: 'webp' });
    });

    it('accepts an archive with scripts or programs inside and leaves it to the virus scan', async () => {
      // A data export (an X/Twitter archive ships .js and .html) or a code
      // project: refused only if ClamAV finds malware in it.
      const zip = await zipWith({
        'Your archive.html': '<html><script src="data/tweets.js"></script></html>',
        'data/tweets.js': 'window.YTD = {}',
        'tools/setup.exe': 'MZ...',
        'src/build.sh': 'echo hi',
      });
      await expect(inspectUpload(await upload('export.zip', MIME.zip, zip))).resolves.toMatchObject({ kind: 'zip' });
    });

    it('refuses an archive whose file name escapes its folder', async () => {
      const zip = await zipWith({ '../escape.txt': 'nope' });
      await rejected(
        await upload('bundle.zip', MIME.zip, zip),
        ATTACHMENT_MESSAGES.UNSAFE_ARCHIVE,
      );
    });

    it('still accepts an honest archive', async () => {
      const zip = await zipWith({ 'notes.txt': 'hello', 'data/values.csv': '1,2,3' });
      await expect(inspectUpload(await upload('bundle.zip', MIME.zip, zip))).resolves.toMatchObject({
        kind: 'zip',
        contentType: 'application/zip',
      });
    });
  });
});
