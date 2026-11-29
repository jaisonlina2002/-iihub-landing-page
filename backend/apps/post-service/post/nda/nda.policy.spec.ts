import { describe, expect, it } from '@jest/globals';

import {
  hasIpConsent,
  IP_CONSENT_VERSION,
  isAccessPolicyValid,
  isIpProtectionValid,
  isLifecycleStatusValid,
  isNdaEligibleType,
  isNdaGated,
  isProjectStageValid,
  PROTECTED_DETAIL_KEYS,
  validStagesForType,
} from '../../../feed-service/posts/post-visibility';
import { publicDetails, lockedDetails } from '../../../feed-service/posts/feed.service';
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

describe('isNdaGated - only Research + Ventures posts, decided by accessPolicy', () => {
  const RESEARCH = 'ug_stem_project';
  const VENTURE = 'startup_idea';

  it('gates NDA_REQUIRED in every eligible type, whatever the case or padding', () => {
    for (const type of [RESEARCH, 'pg_project', 'thesis', 'research_paper', VENTURE, 'startup_venture', 'problem_statement']) {
      expect(isNdaGated(type, { accessPolicy: 'NDA_REQUIRED' })).toBe(true);
      expect(isNdaGated(type, { accessPolicy: 'PUBLIC' })).toBe(false);
    }
    expect(isNdaGated(RESEARCH, { accessPolicy: '  nda_required ' })).toBe(true);
  });

  it('never gates Event, Talent or Ecosystem posts even when they carry accessPolicy', () => {
    for (const type of ['event', 'hackathon', 'job_opening', 'internship_opening', 'freelance_gig', 'mentor_opportunity', 'challenge_competition', 'funding_opportunity', 'lab_resource']) {
      expect(isNdaGated(type, { accessPolicy: 'NDA_REQUIRED' })).toBe(false);
    }
  });

  it('the old ip / patentStatus keys no longer gate anything', () => {
    expect(isNdaGated(RESEARCH, { ip: 'Ready for patent' })).toBe(false);
    expect(isNdaGated(RESEARCH, { ip: 'Patented' })).toBe(false);
    expect(isNdaGated(RESEARCH, { patentStatus: 'READY_FOR_PATENT' })).toBe(false);
    expect(isNdaGated(RESEARCH, { patentStatus: 'PATENTED' })).toBe(false);
    // ...and do not override the access the author chose.
    expect(isNdaGated(RESEARCH, { accessPolicy: 'PUBLIC', ip: 'Ready for patent' })).toBe(false);
    expect(isNdaGated(RESEARCH, { accessPolicy: 'NDA_REQUIRED', ip: 'Open source' })).toBe(true);
  });

  it('does not gate a post without accessPolicy, or malformed details', () => {
    expect(isNdaGated(RESEARCH, {})).toBe(false);
    expect(isNdaGated(RESEARCH, null)).toBe(false);
    expect(isNdaGated(RESEARCH, undefined)).toBe(false);
    expect(isNdaGated(RESEARCH, 'NDA_REQUIRED')).toBe(false);
    expect(isNdaGated(RESEARCH, ['NDA_REQUIRED'])).toBe(false);
  });

  it('exposes which types may carry an NDA', () => {
    expect(isNdaEligibleType('ug_stem_project')).toBe(true);
    expect(isNdaEligibleType('startup_idea')).toBe(true);
    expect(isNdaEligibleType('event')).toBe(false);
    expect(isNdaEligibleType('hackathon')).toBe(false);
  });
});

describe('what a locked viewer still sees', () => {
  it('keeps the card facts and drops only the links to the protected files', () => {
    const details = publicDetails({
      accessPolicy: 'NDA_REQUIRED',
      institution: 'IIT Bombay',
      projectStage: 'Prototype',
      documentPdfUrl: 'https://files.example/plan.pdf',
      githubRepoUrl: 'https://github.com/x/y',
      googleDriveUrl: 'https://drive.example/folder',
      demoVideoUrl: 'https://video.example/demo',
      repo: 'x/y',
      results: 'https://data.example/results',
      doi: 'https://doi.org/10.1/example',
      archive: 'https://shodhganga.example/1',
      deck: 'https://slides.example/deck',
      tags: 'ai,health', // never a detail: the feed carries tags separately
    });

    const locked = lockedDetails(details);
    expect(locked).toEqual({
      accessPolicy: 'NDA_REQUIRED',
      institution: 'IIT Bombay',
      projectStage: 'Prototype',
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

describe('hasIpConsent - the owner consent box on a gated post', () => {
  it('counts only the current wording version, and never shows it on a card', () => {
    expect(hasIpConsent({ ipPublicationConsent: IP_CONSENT_VERSION })).toBe(true);
    expect(hasIpConsent({ ipPublicationConsent: '2020-01-01' })).toBe(false);
    expect(hasIpConsent({ ipPublicationConsent: true })).toBe(false);
    expect(hasIpConsent({})).toBe(false);
    expect(hasIpConsent(null)).toBe(false);
    expect(publicDetails({ accessPolicy: 'NDA_REQUIRED', ipPublicationConsent: IP_CONSENT_VERSION })).toEqual({ accessPolicy: 'NDA_REQUIRED' });
  });
});

describe('isNdaGated - accessPolicy values', () => {
  const RESEARCH = 'ug_stem_project';

  it('PUBLIC in any case is open; NDA_REQUIRED is gated', () => {
    expect(isNdaGated(RESEARCH, { accessPolicy: 'PUBLIC' })).toBe(false);
    expect(isNdaGated(RESEARCH, { accessPolicy: 'public' })).toBe(false);
    expect(isNdaGated(RESEARCH, { accessPolicy: 'NDA_REQUIRED' })).toBe(true);
    expect(isNdaGated(RESEARCH, { accessPolicy: 'nda_required' })).toBe(true);
  });

  it('null/empty/whitespace/invalid accessPolicy fails closed', () => {
    expect(isNdaGated(RESEARCH, { accessPolicy: null })).toBe(true);
    expect(isNdaGated(RESEARCH, { accessPolicy: '' })).toBe(true);
    expect(isNdaGated(RESEARCH, { accessPolicy: '   ' })).toBe(true);
    expect(isNdaGated(RESEARCH, { accessPolicy: 'FOO' })).toBe(true);
    expect(isNdaGated(RESEARCH, { accessPolicy: 42 })).toBe(true);
  });

  it('non-NDA-eligible types are never gated', () => {
    expect(isNdaGated('event', { accessPolicy: 'NDA_REQUIRED' })).toBe(false);
  });
});

describe('Phase 1a validation helpers', () => {
  it('validates lifecycle statuses', () => {
    expect(isLifecycleStatusValid('IN_PROGRESS')).toBe(true);
    expect(isLifecycleStatusValid('FOO')).toBe(false);
    expect(isLifecycleStatusValid(null)).toBe(false);
  });

  it('validates IP protection values', () => {
    expect(isIpProtectionValid('PATENTED')).toBe(true);
    expect(isIpProtectionValid('FOO')).toBe(false);
    expect(isIpProtectionValid(null)).toBe(false);
  });

  it('validates access policy values', () => {
    expect(isAccessPolicyValid('PUBLIC')).toBe(true);
    expect(isAccessPolicyValid('NDA_REQUIRED')).toBe(true);
    expect(isAccessPolicyValid('RESTRICTED')).toBe(false);
    expect(isAccessPolicyValid('FOO')).toBe(false);
  });

  it('validates stages per post type', () => {
    expect(isProjectStageValid('ug_stem_project', 'Prototype')).toBe(true);
    expect(isProjectStageValid('ug_stem_project', 'Published')).toBe(false);
    expect(isProjectStageValid('event', 'Idea')).toBe(false);
    expect(validStagesForType('ug_stem_project')).toContain('Testing');
    expect(validStagesForType('unknown_type')).toEqual([]);
  });
});

describe('Phase 1a PROTECTED_DETAIL_KEYS', () => {
  it('includes patent metadata', () => {
    expect(PROTECTED_DETAIL_KEYS).toContain('patentNumber');
    expect(PROTECTED_DETAIL_KEYS).toContain('patentApplicationNumber');
    expect(PROTECTED_DETAIL_KEYS).toContain('openSourceLicense');
  });
});
