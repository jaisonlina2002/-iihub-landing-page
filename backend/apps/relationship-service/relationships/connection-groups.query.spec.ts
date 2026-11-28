import { BadRequestException } from '@nestjs/common';

import {
  decodeConnectionCursor,
  educationCategory,
  encodeConnectionCursor,
  normalisePlaceName,
} from './connection-groups.query';

const ID = '0b7f3c1e-8f7a-4d0e-9a51-6c2f1d3e4a5b';

describe('connection groups', () => {
  it('normalises case, spaces and punctuation, and nothing more', () => {
    expect(normalisePlaceName('  Bishop   HEBER College. ')).toBe('bishop heber college');
    expect(normalisePlaceName("St. Joseph's School")).toBe('st joseph s school');
    expect(normalisePlaceName('Govt.Polytechnic')).toBe('govt polytechnic');
    // No fuzzy matching: an abbreviation stays its own place.
    expect(normalisePlaceName('SRMIST')).not.toBe(normalisePlaceName('SRM Institute of Science and Technology'));
  });

  it('puts each qualification level in its category, and leaves anything else out', () => {
    expect(educationCategory('school')).toBe('school');
    expect(educationCategory('higher_secondary')).toBe('school');
    expect(['bachelor', 'master', 'phd'].map(educationCategory)).toEqual(['college', 'college', 'college']);
    expect(educationCategory('diploma')).toBe('other_education');
    expect(educationCategory('certificate')).toBeNull();
  });

  it('round-trips a cursor for each order, even when a name has a "|"', () => {
    const at = new Date('2026-01-01T00:00:00.123Z');
    expect(decodeConnectionCursor(encodeConnectionCursor('recent', at, 'x', ID), 'recent')).toEqual({ at, name: '', id: ID });
    expect(decodeConnectionCursor(encodeConnectionCursor('name', at, 'a|b', ID), 'name')).toEqual({ at: null, name: 'a|b', id: ID });
  });

  it('refuses a cursor from the other order or one that is not ours', () => {
    const cursor = encodeConnectionCursor('name', new Date(), 'ann', ID);
    expect(() => decodeConnectionCursor(cursor, 'recent')).toThrow(BadRequestException);
    expect(() => decodeConnectionCursor(Buffer.from('recent|nope|x').toString('base64url'), 'recent')).toThrow(BadRequestException);
    expect(() => decodeConnectionCursor('', 'name')).toThrow(BadRequestException);
  });
});
