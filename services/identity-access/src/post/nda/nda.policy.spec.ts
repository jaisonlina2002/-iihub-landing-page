import { describe, expect, it } from '@jest/globals';

import { isNdaGated, PROTECTED_DETAIL_KEYS } from '../../posts/post-visibility';
import { publicDetails, lockedDetails } from '../../posts/feed.service';
import {
  maySignNda,
  NDA_DECISION_FROM,
  NDA_DECISION_TO,
  ndaUnlocks,
  normalizeSignature,
} from './nda.policy';

/**
 * The NDA gate's decisions, without a database: which IP statuses gate a
 * post, what a locked viewer may still see, who may sign, and which status
 * moves each owner decision allows. The HTTP-level checks live in
 * nda.integration.spec.ts; these are the rules behind them.
 */

describe('isNdaGated - which IP statuses put a post behind the NDA', () => {
  it('gates both spellings of "ready for patent" and "patented"', () => {
    expect(isNdaGated({ ip: 'Ready for patent' })).toBe(true);
    expect(isNdaGated({ ip: 'Patented' })).toBe(true);
    expect(isNdaGated({ patentStatus: 'READY_FOR_PATENT' })).toBe(true);
    expect(isNdaGated({ patentStatus: 'PATENTED' })).toBe(true);
    // Either key is enough: the create form writes `ip`, the hub writes `patentStatus`.
    expect(isNdaGated({ ip: 'Open source', patentStatus: 'PATENTED' })).toBe(true);
    // Whitespace and case from a hand-typed form still gate.
    expect(isNdaGated({ ip: '  ready for patent ' })).toBe(true);
  });

  it('does not gate anything else, including absent or malformed values', () => {
    expect(isNdaGated({ ip: 'Open source' })).toBe(false);
    expect(isNdaGated({ patentStatus: 'NONE' })).toBe(false);
    expect(isNdaGated({})).toBe(false);
    expect(isNdaGated(null)).toBe(false);
    expect(isNdaGated(undefined)).toBe(false);
    expect(isNdaGated('Ready for patent')).toBe(false);
    expect(isNdaGated(['Patented'])).toBe(false);
    expect(isNdaGated({ ip: 42 })).toBe(false);
  });
});

describe('what a locked viewer still sees', () => {
  it('keeps the card facts and drops only the links to the protected files', () => {
    const details = publicDetails({
      ip: 'Ready for patent',
      institution: 'IIT Bombay',
      stage: 'Prototype',
      documentPdfUrl: 'https://files.example/plan.pdf',
      githubRepoUrl: 'https://github.com/x/y',
      googleDriveUrl: 'https://drive.example/folder',
      demoVideoUrl: 'https://video.example/demo',
      repo: 'x/y',
      results: 'https://data.example/results',
      tags: 'ai,health', // never a detail: the feed carries tags separately
    });

    const locked = lockedDetails(details);
    expect(locked).toEqual({
      ip: 'Ready for patent',
      institution: 'IIT Bombay',
      stage: 'Prototype',
    });
    for (const key of PROTECTED_DETAIL_KEYS) expect(locked).not.toHaveProperty(key);
    // Unlocking is not a second transformation: the full details are the default.
    expect(publicDetails({ documentPdfUrl: 'x' })).toEqual({ documentPdfUrl: 'x' });
  });
});

describe('NDA policy', () => {
  it('only an approved agreement unlocks the body and files', () => {
    expect(ndaUnlocks('approved')).toBe(true);
    for (const s of ['pending', 'revoked', 'none', null, undefined]) {
      expect(ndaUnlocks(s)).toBe(false);
    }
  });

  it('any email-verified active user may sign; nobody else', () => {
    const ok = { emailVerified: true, accountState: 'active', deletedAt: null };
    expect(maySignNda(ok)).toBe(true);
    expect(maySignNda({ ...ok, emailVerified: false })).toBe(false);
    expect(maySignNda({ ...ok, accountState: 'pending_verification' })).toBe(false);
    expect(maySignNda({ ...ok, deletedAt: new Date() })).toBe(false);
  });

  it('trims the signature line and bounds it to the column', () => {
    expect(normalizeSignature('  Asha Rao  ')).toBe('Asha Rao');
    expect(normalizeSignature('')).toBe('');
    expect(normalizeSignature('   ')).toBe('');
    expect(normalizeSignature('x'.repeat(500))).toHaveLength(200);
  });

  it('approving only moves a pending row; revoking also takes an approved one back', () => {
    expect(NDA_DECISION_FROM.approve).toEqual(['pending']);
    expect(NDA_DECISION_FROM.revoke).toEqual(['pending', 'approved']);
    expect(NDA_DECISION_TO.approve).toBe('approved');
    expect(NDA_DECISION_TO.revoke).toBe('revoked');
    // A revoked row is re-signed into pending, never decided from revoked.
    expect(NDA_DECISION_FROM.approve).not.toContain('revoked');
    expect(NDA_DECISION_FROM.revoke).not.toContain('revoked');
  });
});
