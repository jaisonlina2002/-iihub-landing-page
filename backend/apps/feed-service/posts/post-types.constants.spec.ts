import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from '@jest/globals';

import {
  isPostTypeCode,
  POST_DOMAINS,
  POST_DOMAIN_IDS,
  POST_TYPE_CODES,
  POST_TYPES,
} from './post-types.constants';

/**
 * M2-5-PST-02: the catalog is the only place a post type's label lives, so the
 * codes in here and the codes in the database CHECK must never drift. This test
 * reads the real migration rather than repeating the list, so adding a 17th
 * type to the schema without adding it here fails before it ever reaches prod.
 * New types widen posts_post_type_check in a later migration, so read the most
 * recent one that redefines the constraint, not the original CREATE TABLE.
 */
// Jest runs with cwd at the package root, the same way the route audit spec
// resolves src/. This suite runs in ESM mode, so there is no __dirname here.
const MIGRATION = path.resolve(
  process.cwd(),
  '..',
  'database',
  'postgres',
  'baseline',
  'migrations',
  // The latest migration that redefines posts_post_type_check (after
  // add_event_post_type, Institution Workspace step 4 added 'announcement').
  '20261124110000_institution_announcements',
  'migration.sql',
);

const codesFromMigration = (): string[] => {
  const sql = fs.readFileSync(MIGRATION, 'utf8');
  const start = sql.indexOf('"posts_post_type_check"');
  expect(start).toBeGreaterThan(-1);

  const block = sql.slice(start, sql.indexOf('))', start));
  return [...block.matchAll(/'([a-z_]+)'/g)].map((match) => match[1]);
};

describe('post type catalog (M2-5-PST-02)', () => {
  it('offers the 16 universal post types from Master doc 3.1.2, plus the institution announcement', () => {
    expect(POST_TYPES).toHaveLength(17);
    expect(POST_TYPE_CODES).toHaveLength(17);
    expect(POST_TYPE_CODES[16]).toBe('announcement');
  });

  it('uses the exact codes the database CHECK allows', () => {
    expect([...POST_TYPE_CODES]).toEqual(codesFromMigration());
  });

  it('has a unique code and a unique label per type', () => {
    expect(new Set(POST_TYPES.map((type) => type.id)).size).toBe(POST_TYPES.length);
    expect(new Set(POST_TYPES.map((type) => type.label)).size).toBe(POST_TYPES.length);
  });

  it('never exposes a display label as the stored code', () => {
    for (const type of POST_TYPES) {
      expect(type.id).toBe(type.id.toLowerCase());
      expect(type.id).not.toContain(' ');
      expect(type.id).not.toContain('/');
    }
  });

  it('only points types at a declared domain', () => {
    expect(POST_DOMAINS.map((domain) => domain.id)).toEqual([...POST_DOMAIN_IDS]);

    for (const type of POST_TYPES) {
      expect(POST_DOMAIN_IDS).toContain(type.domain);
    }
  });

  it('fills every domain with at least one type', () => {
    for (const domainId of POST_DOMAIN_IDS) {
      const members = POST_TYPES.filter((type) => type.domain === domainId);
      expect(members.length).toBeGreaterThan(0);
    }
  });

  it('gives every domain a label and a blurb', () => {
    for (const domain of POST_DOMAINS) {
      expect(domain.label.trim()).not.toBe('');
      expect(domain.blurb.trim()).not.toBe('');
    }
  });

  it('narrows untrusted input to a real code only', () => {
    expect(isPostTypeCode('hackathon')).toBe(true);
    expect(isPostTypeCode('Hackathon')).toBe(false);
    expect(isPostTypeCode('not_a_type')).toBe(false);
    expect(isPostTypeCode(undefined)).toBe(false);
    expect(isPostTypeCode(12)).toBe(false);
  });
});
