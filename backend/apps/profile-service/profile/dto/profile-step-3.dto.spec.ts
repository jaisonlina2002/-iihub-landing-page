import { describe, expect, it } from '@jest/globals';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { PROFILE_LIMITS } from '../profile.constants';
import { asCertificationList } from '../profile.service';
import { ProfileStep3Dto } from './profile-step-3.dto';

const errorsFor = async (input: Record<string, unknown>) => validate(plainToInstance(ProfileStep3Dto, input));
const cert = { name: 'AWS Cloud Practitioner', issuer: 'Amazon Web Services', year: 2025, credentialUrl: 'https://aws.amazon.com/verify/abc' };

describe('ProfileStep3Dto skills', () => {
  it('keeps the spelling that was typed, collapses spaces and drops case-insensitive repeats', () => {
    const dto = plainToInstance(ProfileStep3Dto, {
      skills: ['AutoCAD', ' autocad ', 'CNC   Machining', 'HYSYS', 'hysys'],
    });

    expect(dto.skills).toEqual(['AutoCAD', 'CNC Machining', 'HYSYS']);
  });
});

describe('ProfileStep3Dto certifications', () => {
  it('accepts a full row, a row with no year or link, and an empty list (which clears them)', async () => {
    expect(await errorsFor({ certifications: [cert] })).toHaveLength(0);
    expect(await errorsFor({ certifications: [{ name: 'NPTEL Python', issuer: 'IIT Madras' }] })).toHaveLength(0);
    expect(await errorsFor({ certifications: [{ ...cert, credentialUrl: '' }] })).toHaveLength(0);
    expect(await errorsFor({ certifications: [] })).toHaveLength(0);
    expect(await errorsFor({})).toHaveLength(0);
  });

  it.each([
    ['no name', { ...cert, name: '  ' }],
    ['no issuer', { ...cert, issuer: '' }],
    ['a year before 1950', { ...cert, year: 1900 }],
    ['a year after 2100', { ...cert, year: 2200 }],
    ['a year that is not a whole number', { ...cert, year: 2024.5 }],
    ['a script link', { ...cert, credentialUrl: 'javascript:alert(1)' }],
    ['a link that is not a web address', { ...cert, credentialUrl: 'ftp://example.com/x' }],
    ['a name over the limit', { ...cert, name: 'x'.repeat(PROFILE_LIMITS.CERTIFICATION_NAME_MAX + 1) }],
  ])('refuses %s', async (_label, row) => {
    expect(await errorsFor({ certifications: [row] })).not.toHaveLength(0);
  });

  it('refuses more than the most rows', async () => {
    const many = Array.from({ length: PROFILE_LIMITS.CERTIFICATIONS_MAX + 1 }, () => cert);
    expect(await errorsFor({ certifications: many })).not.toHaveLength(0);
  });
});

describe('asCertificationList', () => {
  it('reads the stored rows into the shape the screens use', () => {
    expect(
      asCertificationList([
        { name: ' AWS ', issuer: 'Amazon', year: 2025, credential_url: 'https://aws.amazon.com/v/1' },
        { name: 'No year', issuer: 'Org', year: null, credential_url: null },
      ]),
    ).toEqual([
      { name: 'AWS', issuer: 'Amazon', year: 2025, credentialUrl: 'https://aws.amazon.com/v/1' },
      { name: 'No year', issuer: 'Org', year: null, credentialUrl: null },
    ]);
  });

  it('leaves out rows that are not well formed and links that are not web addresses', () => {
    expect(asCertificationList(null)).toEqual([]);
    expect(asCertificationList('x')).toEqual([]);
    expect(
      asCertificationList([null, 'text', { name: 'Only a name' }, { name: 'A', issuer: 'B', year: '2020', credential_url: 'javascript:alert(1)' }]),
    ).toEqual([{ name: 'A', issuer: 'B', year: null, credentialUrl: null }]);
  });
});
