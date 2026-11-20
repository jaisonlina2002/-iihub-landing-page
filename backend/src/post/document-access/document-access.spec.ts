import { Readable } from 'node:stream';

import { describe, expect, it } from '@jest/globals';
import { PDFDocument } from 'pdf-lib';

import {
  DOWNLOAD_TOKEN_TTL_SECONDS,
  grantIsLive,
  mayDownloadDirectly,
  mayRequestAccess,
} from './document-access.policy';
import { documentTokenKey, signDownloadToken, verifyDownloadToken } from './download-token';
import { PdfWatermarkError, readAll, watermarkLabel, watermarkPdf } from './pdf-watermark';

const ATTACHMENT = '11111111-1111-4111-8111-111111111111';
const USER = '22222222-2222-4222-8222-222222222222';
const REQUEST = '33333333-3333-4333-8333-333333333333';

describe('document access policy', () => {
  it('an open file is direct for everyone; an on_request file only for its managers', () => {
    expect(mayDownloadDirectly('open', false)).toBe(true);
    expect(mayDownloadDirectly('on_request', true)).toBe(true);
    expect(mayDownloadDirectly('on_request', false)).toBe(false);
  });

  it('only an approved request is a live grant', () => {
    expect(grantIsLive('approved')).toBe(true);
    for (const s of ['pending', 'rejected', 'revoked', null, undefined]) expect(grantIsLive(s)).toBe(false);
  });

  it('any email-verified active user may ask; nobody else', () => {
    const ok = { emailVerified: true, accountState: 'active', deletedAt: null };
    expect(mayRequestAccess(ok)).toBe(true);
    expect(mayRequestAccess({ ...ok, emailVerified: false })).toBe(false);
    expect(mayRequestAccess({ ...ok, accountState: 'pending_verification' })).toBe(false);
    expect(mayRequestAccess({ ...ok, deletedAt: new Date() })).toBe(false);
  });

  it('tokens live 30 minutes (confirmed decision)', () => {
    expect(DOWNLOAD_TOKEN_TTL_SECONDS).toBe(1800);
  });
});

describe('download token', () => {
  const key = documentTokenKey('test-document-secret', undefined);
  const now = 1_800_000_000;
  const claims = { a: ATTACHMENT, u: USER, r: REQUEST, exp: now + DOWNLOAD_TOKEN_TTL_SECONDS };

  it('round-trips', () => {
    expect(verifyDownloadToken(key, signDownloadToken(key, claims), now)).toEqual(claims);
  });

  it('is refused once expired', () => {
    const token = signDownloadToken(key, claims);
    expect(verifyDownloadToken(key, token, claims.exp)).toBeNull();
    expect(verifyDownloadToken(key, token, claims.exp + 1)).toBeNull();
  });

  it('is refused when any claim is altered', () => {
    const [v, , sig] = signDownloadToken(key, claims).split('.');
    const forged = Buffer.from(JSON.stringify({ ...claims, u: '44444444-4444-4444-8444-444444444444' })).toString('base64url');
    expect(verifyDownloadToken(key, `${v}.${forged}.${sig}`, now)).toBeNull();
  });

  it('is refused under another key, and the derived key differs from the JWT secret itself', () => {
    const token = signDownloadToken(key, claims);
    expect(verifyDownloadToken(documentTokenKey('other', undefined), token, now)).toBeNull();
    const derived = documentTokenKey(undefined, 'jwt-secret');
    expect(derived.equals(Buffer.from('jwt-secret'))).toBe(false);
    expect(verifyDownloadToken(derived, signDownloadToken(derived, claims), now)).toEqual(claims);
  });

  it('refuses garbage without throwing', () => {
    for (const t of ['', 'v1', 'v1..', 'v2.a.b', 'x'.repeat(5000), 'v1.!!!.???']) {
      expect(verifyDownloadToken(key, t, now)).toBeNull();
    }
  });

  it('needs a secret to boot', () => {
    expect(() => documentTokenKey(undefined, undefined)).toThrow(/DOCUMENT_TOKEN_SECRET or JWT_SECRET/);
  });
});

describe('PDF watermark', () => {
  const stamp = { username: 'asha.k', traceId: REQUEST, at: new Date('2026-11-12T10:30:00Z') };

  async function pdf(pages: number): Promise<Uint8Array> {
    const doc = await PDFDocument.create();
    for (let i = 0; i < pages; i++) doc.addPage([595, 842]);
    return doc.save();
  }

  it('names the downloader, the time and the trace ref - and no email or full name', () => {
    expect(watermarkLabel(stamp)).toBe('Downloaded by @asha.k | 2026-11-12 10:30 UTC | ref 33333333');
  });

  it('only prints ASCII, so a non-Latin handle cannot crash the standard font', () => {
    expect(watermarkLabel({ ...stamp, username: 'आशा' })).toMatch(/^Downloaded by @\?+ \|/);
  });

  it('stamps every page and keeps the page count', async () => {
    const out = await watermarkPdf(await pdf(3), stamp);
    const doc = await PDFDocument.load(out);
    expect(doc.getPageCount()).toBe(3);
    expect(doc.getSubject()).toBe('IIHUB download ref 33333333');
    // Each page gained a content stream carrying the stamp.
    expect(Buffer.from(out).length).toBeGreaterThan(Buffer.from(await pdf(3)).length);
  });

  it('fails closed on something that is not a PDF', async () => {
    await expect(watermarkPdf(Buffer.from('not a pdf at all'), stamp)).rejects.toBeInstanceOf(PdfWatermarkError);
  });

  it('readAll refuses a stream over the limit', async () => {
    const big = Readable.from([Buffer.alloc(10), Buffer.alloc(10)]);
    await expect(readAll(big, 15)).rejects.toBeInstanceOf(PdfWatermarkError);
    await expect(readAll(Readable.from([Buffer.alloc(10)]), 15)).resolves.toHaveLength(10);
  });
});
