import { BASE_RULES, UploadGuard, isDangerousName } from './upload-guard';

describe('upload security guard (M2-5-PST-03 support)', () => {
  const guard = new UploadGuard(BASE_RULES);

  const png = Buffer.concat([
    Buffer.from('\x89PNG\r\n\x1a\n', 'binary'),
    Buffer.from('rest of a plausible png body'),
  ]);
  const jpeg = Buffer.from('\xff\xd8\xff\xe0JFIF-ish', 'binary');
  const pdf = Buffer.from('%PDF-1.7\n%plain pdf body\n', 'binary');
  const webp = Buffer.from('RIFF\x00\x00\x00\x00WEBPVP8 ', 'binary');

  const call = (filename: string, declaredMime: string | undefined, buffer: Buffer) =>
    guard.guard({ filename, declaredMime, buffer });

  it('lets a clean upload through and names it itself', () => {
    const result = call('team photo 2026.png', 'image/png', png);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.mime).toBe('image/png');
      expect(result.storedName).toMatch(/^[0-9a-z]+\.png\.[0-9a-f]{24}$/);
      expect(result.storedName).not.toContain('team photo');
      expect(result.displayFilename).toBe('team photo 2026.png');
    }
  });

  it('accepts every allowed family on its real magic bytes', () => {
    for (const [mime, buf] of [
      ['image/jpeg', jpeg],
      ['image/webp', webp],
      ['application/pdf', pdf],
    ] as const) {
      expect(call('f', mime, buf).ok).toBe(true);
    }
  });

  describe('size and emptiness', () => {
    it('refuses a zero-byte file', () => {
      expect(call('a.png', 'image/png', Buffer.alloc(0))).toMatchObject({ ok: false });
    });

    it('refuses an over-ceiling file measured from the bytes, not the claim', () => {
      const big = Buffer.concat([png, Buffer.alloc(BASE_RULES.maxBytes)]);
      expect(call('big.png', 'image/png', big)).toMatchObject({ ok: false });
    });

    it('refuses a payload that is almost all zero bytes', () => {
      expect(call('nulls.png', 'image/png', Buffer.concat([png.subarray(0, 8), Buffer.alloc(4096)])))
        .toMatchObject({ ok: false });
    });
  });

  describe('filename attacks', () => {
    const refused = (name: string) => expect(call(name, 'image/png', png)).toMatchObject({ ok: false });

    it('refuses path traversal in every shape', () => {
      refused('../../etc/passwd.png');
      refused('..\\..\\win.ini.png');
      refused('/etc/shadow.png');
    });

    it('refuses null bytes and control characters', () => {
      refused(`photo.png${String.fromCharCode(0)}.php`);
      refused(`pho${String.fromCharCode(1)}to.png`);
    });

    it('refuses shell-hostile characters', () => {
      refused('file; rm -rf .png');
      refused('file$(id).png');
      refused('file|nc.png');
    });

    it('refuses Windows terminal-device names', () => {
      refused('CON.png');
      refused('lpt1.png');
    });

    it('refuses an empty name and keeps server naming for anything long', () => {
      refused('');
      const longName = 'x'.repeat(500) + '.png';
      const result = call(longName, 'image/png', png);
      if (result.ok) expect(result.displayFilename.length).toBeLessThanOrEqual(200);
    });
  });

  describe('type attacks: content must match what it claims', () => {
    it('refuses a declared type that no allow-list entry matches', () => {
      expect(call('x.gif', 'image/gif', png)).toMatchObject({ ok: false });
      expect(call('x.svg', 'image/svg+xml', Buffer.from('<svg/>'))).toMatchObject({ ok: false });
      expect(call('x.exe', 'application/octet-stream', Buffer.from('MZ\x90\x00'))).toMatchObject({ ok: false });
    });

    it('refuses a real PNG renamed to PDF (magic says PNG, claim says PDF)', () => {
      expect(call('report.pdf', 'application/pdf', png)).toMatchObject({ ok: false });
    });

    it('refuses a real PDF renamed to JPEG', () => {
      expect(call('photo.jpg', 'image/jpeg', pdf)).toMatchObject({ ok: false });
    });

    it('refuses a file whose magic fits nothing at all', () => {
      expect(call('blob.png', 'image/png', Buffer.from('just some text, no signature'))).toMatchObject({ ok: false });
    });
  });

  describe('embedded-payload attacks inside allowed families', () => {
    it('refuses PHP code hidden inside a PNG', () => {
      const evil = Buffer.concat([png, Buffer.from('<?php system($_GET["c"]); ?>')]);
      expect(call('shell.png', 'image/png', evil)).toMatchObject({ ok: false });
    });

    it('refuses a script tag hidden inside a JPEG', () => {
      const evil = Buffer.concat([jpeg, Buffer.from('<script>alert(1)</script>')]);
      expect(call('xss.jpg', 'image/jpeg', evil)).toMatchObject({ ok: false });
    });

    it('refuses a PE executable glued onto a WEBP', () => {
      const evil = Buffer.concat([webp, Buffer.from('MZ\x90\x00\x03')]);
      expect(call('trojan.webp', 'image/webp', evil)).toMatchObject({ ok: false });
    });

    it('refuses PDFs that carry JavaScript, launches or acroform tricks', () => {
      for (const marker of ['/JavaScript', '/JS', '/Launch', '/OpenAction', '/AcroForm']) {
        const evil = Buffer.concat([pdf, Buffer.from(`${marker} (attack)`)]);
        const result = call(`evil-${marker.slice(1)}.pdf`, 'application/pdf', evil);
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
});
