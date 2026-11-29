import { describe, expect, it } from '@jest/globals';

import { lockedDetails, publicDetails } from './feed.service';
import {
  isLifecycleStatusValid,
  isNdaGated,
  isProjectStageValid,
  LIFECYCLE_STATUSES,
  PROJECT_STAGES_BY_TYPE,
  PROTECTED_DETAIL_KEYS,
} from './post-visibility';

/**
 * Phase 1 (lifecycle status, IP protection, NDA access policy): the pure rules
 * the feed and the composer rely on, without a database. Precedence of
 * `accessPolicy` over the legacy fields is covered in nda.policy.spec.ts; this
 * file adds what that one does not: every stage of every type, case
 * sensitivity, and what a viewer actually sees of the new patent metadata.
 */

const PATENT_METADATA = {
  patentApplicationNumber: 'IN202641000123',
  patentGrantDate: '2026-10-01',
  patentTitle: 'Low-cost soil sensor',
  patentNumber: 'IN512345',
  patentApplicationStatus: 'Granted',
  patentJurisdiction: 'India',
  patentFilingDate: '2025-04-01',
  openSourceLicense: 'MIT',
  patentReadiness: 'ready',
};

describe('project lifecycle status', () => {
  it('accepts every supported status, exactly as spelled', () => {
    for (const status of LIFECYCLE_STATUSES) expect(isLifecycleStatusValid(status)).toBe(true);
  });

  it('rejects other spellings, padding and non-strings', () => {
    for (const bad of ['in_progress', 'In Progress', ' IN_PROGRESS', 'COMPLETED ', 'DONE', '', undefined, 1, {}]) {
      expect(isLifecycleStatusValid(bad)).toBe(false);
    }
  });
});

describe('project stage per post type', () => {
  const types = Object.keys(PROJECT_STAGES_BY_TYPE);

  it('covers exactly the seven project post types', () => {
    expect(types.sort()).toEqual(
      ['pg_project', 'problem_statement', 'research_paper', 'startup_idea', 'startup_venture', 'thesis', 'ug_stem_project'].sort(),
    );
  });

  it('accepts every stage of each type for that type', () => {
    for (const type of types) {
      for (const stage of PROJECT_STAGES_BY_TYPE[type]) expect(isProjectStageValid(type, stage)).toBe(true);
    }
  });

  it("rejects another type's stage that is not in this type's own list", () => {
    for (const type of types) {
      const own = new Set(PROJECT_STAGES_BY_TYPE[type]);
      const foreign = types.flatMap((t) => PROJECT_STAGES_BY_TYPE[t]).filter((s) => !own.has(s));
      expect(foreign.length).toBeGreaterThan(0);
      for (const stage of foreign) expect(isProjectStageValid(type, stage)).toBe(false);
    }
  });

  it('rejects any stage on a non-project type, and wrong case', () => {
    expect(isProjectStageValid('hackathon', 'Idea')).toBe(false);
    expect(isProjectStageValid('ug_stem_project', 'idea')).toBe(false);
    expect(isProjectStageValid('ug_stem_project', null)).toBe(false);
  });
});

describe('IP protection does not decide access', () => {
  it('ipProtection alone never gates a post: access stays with accessPolicy or the legacy fields', () => {
    for (const ipProtection of ['PATENTED', 'PATENT_PENDING', 'TRADE_SECRET', 'COPYRIGHT']) {
      expect(isNdaGated('thesis', { ipProtection })).toBe(false);
      expect(isNdaGated('thesis', { ipProtection, accessPolicy: 'PUBLIC' })).toBe(false);
      expect(isNdaGated('thesis', { ipProtection, accessPolicy: 'NDA_REQUIRED' })).toBe(true);
    }
  });
});

describe('patent metadata a viewer sees', () => {
  const details = {
    ...PATENT_METADATA,
    lifecycleStatus: 'IN_PROGRESS',
    projectStage: 'Prototype',
    ipProtection: 'PATENTED',
    accessPolicy: 'NDA_REQUIRED',
    ipPublicationConsent: '2026-11-27',
    stage: 'Prototype',
  };

  it('every new patent field is in the protected list', () => {
    for (const key of Object.keys(PATENT_METADATA)) expect(PROTECTED_DETAIL_KEYS).toContain(key);
  });

  it('a viewer without NDA access (locked view) gets none of the patent metadata', () => {
    const locked = lockedDetails(publicDetails(details));
    for (const key of Object.keys(PATENT_METADATA)) expect(locked).not.toHaveProperty(key);
    // The card still says what kind of protection applies and how to get access.
    expect(locked).toMatchObject({ ipProtection: 'PATENTED', accessPolicy: 'NDA_REQUIRED', lifecycleStatus: 'IN_PROGRESS' });
  });

  it('the owner consent record is never a card fact, locked or not', () => {
    expect(publicDetails(details)).not.toHaveProperty('ipPublicationConsent');
  });

  it('an unlocked (approved or PUBLIC) view keeps the metadata the author published', () => {
    const open = publicDetails({ ...details, accessPolicy: 'PUBLIC' });
    for (const [key, value] of Object.entries(PATENT_METADATA)) expect(open[key]).toBe(value);
  });
});
