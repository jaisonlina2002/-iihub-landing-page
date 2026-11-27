import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
  ATTACHMENT_GUARD_RULES,
  BASE_RULES,
  RESUME_GUARD_RULES,
  UploadGuard,
  isDangerousName,
  safeUploadName,
} from './upload-guard';
import { bufferSource, inspectZip } from './zip-inspection';

describe('upload security guard (M2-5-PST-03 support)', () => {
  const guard = new UploadGuard(BASE_RULES);

  const png = Buffer.concat([
    Buffer.from('\x89PNG\r\n\x1a\n', 'binary'),
    Buffer.from('rest of a plausible png body'),
  ]);
  const jpeg = Buffer.from('\xff\xd8\xff\xe0JFIF-ish', 'binary');
  const pdf = Buffer.from('%PDF-1.7\n%plain pdf body\n', 'binary');
  const webp = Buffer.from('RIFF\x00\x00\x00\x00WEBPVP8 ', 'binary');

  const call = async (filename: string, declaredMime: string | undefined, buffer: Buffer) =>
    guard.guard({ filename, declaredMime, buffer });

  it('lets a clean upload through and names it itself', async () => {
    const result = await call('team photo 2026.png', 'image/png', png);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.mime).toBe('image/png');
      expect(result.storedName).toMatch(/^[0-9a-z]+\.png\.[0-9a-f]{24}$/);
      expect(result.storedName).not.toContain('team photo');
      expect(result.displayFilename).toBe('team photo 2026.png');
      expect(result.kind).toBe('png');
    }
  });

  it('accepts every allowed family on its real magic bytes', async () => {
    for (const [mime, buf] of [
      ['image/jpeg', jpeg],
      ['image/webp', webp],
      ['application/pdf', pdf],
    ] as const) {
      expect((await call('f', mime, buf)).ok).toBe(true);
    }
  });

  describe('size and emptiness', () => {
    it('refuses a zero-byte file', async () => {
      expect(await call('a.png', 'image/png', Buffer.alloc(0))).toMatchObject({ ok: false });
    });

    it('refuses an over-ceiling file measured from the bytes, not the claim', async () => {
      const big = Buffer.concat([png, Buffer.alloc(BASE_RULES.maxBytes)]);
      expect(await call('big.png', 'image/png', big)).toMatchObject({ ok: false });
    });

    it('refuses a payload that is almost all zero bytes', async () => {
      expect(
        await call('nulls.png', 'image/png', Buffer.concat([png.subarray(0, 8), Buffer.alloc(4096)])),
      ).toMatchObject({ ok: false });
    });
  });

  describe('filename attacks', () => {
    const refused = async (name: string) =>
      expect(await call(name, 'image/png', png)).toMatchObject({ ok: false });

    it('refuses path traversal in every shape', async () => {
      await refused('../../etc/passwd.png');
      await refused('..\\..\\win.ini.png');
      await refused('/etc/shadow.png');
    });

    it('refuses null bytes and control characters', async () => {
      await refused(`photo.png${String.fromCharCode(0)}.php`);
      await refused(`pho${String.fromCharCode(1)}to.png`);
    });

    it('refuses shell-hostile characters', async () => {
      await refused('file; rm -rf .png');
      await refused('file$(id).png');
      await refused('file|nc.png');
    });

    it('refuses Windows terminal-device names', async () => {
      await refused('CON.png');
      await refused('lpt1.png');
    });

    it('refuses an empty name and keeps server naming for anything long', async () => {
      await refused('');
      const longName = `${'x'.repeat(500)}.png`;
      const result = await call(longName, 'image/png', png);
      if (result.ok) expect(result.displayFilename.length).toBeLessThanOrEqual(200);
    });
  });

  describe('type attacks: content must match what it claims', () => {
    it('refuses a declared type that no allow-list entry matches', async () => {
      expect(await call('x.gif', 'image/gif', png)).toMatchObject({ ok: false });
      expect(await call('x.svg', 'image/svg+xml', Buffer.from('<svg/>'))).toMatchObject({ ok: false });
      expect(await call('x.exe', 'application/octet-stream', Buffer.from('MZ\x90\x00'))).toMatchObject({
        ok: false,
      });
    });

    it('refuses a real PNG renamed to PDF (magic says PNG, claim says PDF)', async () => {
      expect(await call('report.pdf', 'application/pdf', png)).toMatchObject({ ok: false });
    });

    it('refuses a real PDF renamed to JPEG', async () => {
      expect(await call('photo.jpg', 'image/jpeg', pdf)).toMatchObject({ ok: false });
    });

    it('refuses a file whose magic fits nothing at all', async () => {
      expect(await call('blob.png', 'image/png', Buffer.from('just some text, no signature'))).toMatchObject({
        ok: false,
      });
    });
  });

  describe('embedded-payload attacks inside allowed families', () => {
    it('refuses PHP code hidden inside a PNG', async () => {
      const evil = Buffer.concat([png, Buffer.from('<?php system($_GET["c"]); ?>')]);
      expect(await call('shell.png', 'image/png', evil)).toMatchObject({ ok: false });
    });

    it('refuses a script tag hidden inside a JPEG', async () => {
      const evil = Buffer.concat([jpeg, Buffer.from('<script>alert(1)</script>')]);
      expect(await call('xss.jpg', 'image/jpeg', evil)).toMatchObject({ ok: false });
    });

    it('takes an MZ run inside a WEBP as picture data, not a trojan', async () => {
      // The two bytes MZ are ordinary data inside a picture: a whole-file scan
      // for them refuses every large photo on earth. A real executable cannot
      // pose as one either - the byte signature decides the type, and a PE
      // never starts with RIFF/WEBP.
      const picture = Buffer.concat([webp, Buffer.from('MZ\x90\x00\x03')]);
      expect(await call('photo.webp', 'image/webp', picture)).toMatchObject({ ok: true });
    });

    it('refuses a file that IS an executable, whatever it is named', async () => {
      const exe = Buffer.from('MZ\x90\x00\x03\x00\x00\x00\x00\x00\x00\x00\x00');
      // No allowed family's signature matches it, so it is refused outright.
      expect(await call('setup.png', 'image/png', exe)).toMatchObject({ ok: false });
    });

    it('refuses PDFs that carry JavaScript, launches or acroform tricks', async () => {
      for (const marker of ['/JavaScript', '/JS', '/Launch', '/OpenAction', '/AcroForm']) {
        const evil = Buffer.concat([pdf, Buffer.from(`${marker} (attack)`)]);
        const result = await call(`evil-${marker.slice(1)}.pdf`, 'application/pdf', evil);
        expect(result.ok).toBe(false);
      }
    });
  });

  describe('isDangerousName (unit level)', () => {
    it('marks the classics as dangerous and honest names as safe', () => {
      expect(isDangerousName('../../etc/passwd')).toBe(true);
      expect(isDangerousName('friendly file name.png')).toBe(false);
      expect(isDangerousName('.hidden')).toBe(true);
      expect(isDangerousName('a|b.png')).toBe(true);
    });
  });

  describe('safeUploadName', () => {
    it('keeps the last path segment and drops shell-hostile punctuation', () => {
      expect(safeUploadName('C:\\Users\\me\\report.pdf')).toBe('report.pdf');
      expect(safeUploadName("Sarjun's Resume.pdf")).toBe('Sarjuns Resume.pdf');
      expect(safeUploadName('a|b;c.pdf')).toBe('abc.pdf');
    });

    it('returns null when nothing usable is left', () => {
      expect(safeUploadName('   ')).toBeNull();
      expect(safeUploadName('')).toBeNull();
    });

    it('produces a name the guard accepts', async () => {
      const safe = safeUploadName('C:\\Users\\me\\report.pdf')!;
      expect(isDangerousName(safe)).toBe(false);
    });
  });

  describe('the attachment rules', () => {
    const attachmentGuard = new UploadGuard(ATTACHMENT_GUARD_RULES);
    const guardFile = async (filename: string, declaredMime: string | undefined, content: Buffer) => {
      const dir = await mkdtemp(path.join(tmpdir(), 'iihub-guard-'));
      try {
        const filePath = path.join(dir, 'upload');
        await writeFile(filePath, content);
        return await attachmentGuard.guard({ filename, declaredMime, path: filePath });
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    };

    it('accepts every kind the test case lists, on its real bytes', async () => {
      const zip = await makeZip({ 'readme.txt': 'hello' });
      const office = await makeZip({
        '[Content_Types].xml': '<Types/>',
        'word/document.xml': '<doc/>',
      });
      for (const [name, mime, content] of [
        ['report.pdf', 'application/pdf', pdf],
        ['photo.png', 'image/png', png],
        ['photo.jpg', 'image/jpeg', jpeg],
        ['flyer.webp', 'image/webp', webp],
        ['notes.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', office],
        ['bundle.zip', 'application/zip', zip],
      ] as const) {
        const result = await guardFile(name, mime, content);
        expect(result.ok).toBe(true);
      }
    });

    it('reads the file from disk without loading it whole', async () => {
      const dir = await mkdtemp(path.join(tmpdir(), 'iihub-guard-'));
      try {
        const filePath = path.join(dir, 'big.png');
        // The hostile marker sits past the first megabyte, so only the
        // chunked scan can find it.
        const filler = Buffer.alloc(2 * 1024 * 1024, 0x41);
        await writeFile(filePath, Buffer.concat([png, filler, Buffer.from('<?php echo 1; ?>')]));
        const result = await attachmentGuard.guard({
          filename: 'big.png',
          declaredMime: 'image/png',
          path: filePath,
        });
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.code).toBe('hostile-payload');
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    });

    it('accepts a large picture whose pixels carry the MZ run', async () => {
      // The two bytes MZ inside a multi-megabyte image are ordinary data, not
      // a disguised executable: a whole-file scan for them refuses every real
      // photo. A PE is already impossible here - the signature decides the
      // type, and a PE never starts with a PNG's bytes.
      const filler = Buffer.alloc(2 * 1024 * 1024, 0x41);
      const result = await guardFile('photo.png', 'image/png', Buffer.concat([png, filler, Buffer.from('MZ')]));
      expect(result.ok).toBe(true);
    });

    it('leaves an archive with a program or scripts inside to the virus scan', async () => {
      const zip = await makeZip({ 'payload.exe': 'MZ...', 'data/tweets.js': 'x', 'index.html': '<script>1</script><?php ?>' });
      const result = await guardFile('bundle.zip', 'application/zip', zip);
      expect(result).toMatchObject({ ok: true, kind: 'zip' });
    });

    it('leaves PDF actions and forms to the virus scan', async () => {
      for (const marker of ['/JavaScript', '/JS', '/Launch', '/OpenAction', '/AcroForm']) {
        const result = await guardFile('resume.pdf', 'application/pdf', Buffer.concat([pdf, Buffer.from(`${marker} (x)`)]));
        expect(result).toMatchObject({ ok: true, kind: 'pdf' });
      }
    });

    it('inspectZip still refuses programs by default; post attachments opt out', async () => {
      const zip = await makeZip({ 'payload.exe': 'MZ...' });
      expect(await inspectZip(bufferSource(zip))).toMatchObject({ ok: false });
      expect(await inspectZip(bufferSource(zip), { refuseDangerousExtensions: false })).toMatchObject({ ok: true });
      // Structure is judged either way: a name that escapes its folder.
      const slip = await makeZip({ '../escape.txt': 'nope' });
      expect(await inspectZip(bufferSource(slip), { refuseDangerousExtensions: false })).toMatchObject({ ok: false });
    });

    it('still refuses PHP code hidden inside a picture', async () => {
      const result = await guardFile('shell.png', 'image/png', Buffer.concat([png, Buffer.from('<?php system(1); ?>')]));
      expect(result).toMatchObject({ ok: false, code: 'hostile-payload' });
    });

    it('refuses an archive whose file name escapes its folder', async () => {
      const zip = await makeZip({ '../escape.txt': 'nope' });
      const result = await guardFile('bundle.zip', 'application/zip', zip);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.code).toBe('unsafe-archive');
    });
  });

  describe('the resume rules', () => {
    const resumeGuard = new UploadGuard(RESUME_GUARD_RULES);

    it('rejects a plain text resume', async () => {
      const result = await resumeGuard.guard({
        filename: 'cv.txt',
        declaredMime: 'text/plain',
        buffer: Buffer.from('Name\nSkills\n'),
      });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.code).toBe('type-mismatch');
    });

    it('leaves a PDF carrying an OpenAction or a form to the virus scan', async () => {
      for (const marker of ['/OpenAction (x)', '/AcroForm << >>', '/JavaScript']) {
        const result = await resumeGuard.guard({
          filename: 'cv.pdf',
          declaredMime: 'application/pdf',
          buffer: Buffer.concat([pdf, Buffer.from(marker)]),
        });
        expect(result).toMatchObject({ ok: true, kind: 'pdf' });
      }
    });
  });
});

/** A minimal ZIP writer, so the tests do not depend on a zip library. */
async function makeZip(entries: Record<string, string>): Promise<Buffer> {
  const { deflateRawSync } = await import('node:zlib');
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;

  for (const [name, content] of Object.entries(entries)) {
    const nameBytes = Buffer.from(name, 'utf8');
    const raw = Buffer.from(content, 'utf8');
    const compressed = deflateRawSync(raw);
    const crc = 0;

    const local = Buffer.alloc(30 + nameBytes.length + compressed.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28);
    nameBytes.copy(local, 30);
    compressed.copy(local, 30 + nameBytes.length);
    locals.push(local);

    const header = Buffer.alloc(46 + nameBytes.length);
    header.writeUInt32LE(0x02014b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(20, 6);
    header.writeUInt16LE(0, 8);
    header.writeUInt16LE(8, 10);
    header.writeUInt16LE(0, 12);
    header.writeUInt16LE(0, 14);
    header.writeUInt32LE(crc, 16);
    header.writeUInt32LE(compressed.length, 20);
    header.writeUInt32LE(raw.length, 24);
    header.writeUInt16LE(nameBytes.length, 28);
    header.writeUInt16LE(0, 30);
    header.writeUInt16LE(0, 32);
    header.writeUInt16LE(0, 34);
    header.writeUInt16LE(0, 36);
    header.writeUInt32LE(0, 38);
    header.writeUInt32LE(offset, 42);
    nameBytes.copy(header, 46);
    central.push(header);

    offset += local.length;
  }

  const localBlock = Buffer.concat(locals);
  const centralBlock = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(Object.keys(entries).length, 8);
  end.writeUInt16LE(Object.keys(entries).length, 10);
  end.writeUInt32LE(centralBlock.length, 12);
  end.writeUInt32LE(localBlock.length, 16);
  end.writeUInt16LE(0, 20);

  return Buffer.concat([localBlock, centralBlock, end]);
}
