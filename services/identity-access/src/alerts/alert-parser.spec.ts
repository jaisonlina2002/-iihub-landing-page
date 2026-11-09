import { describe, expect, it } from '@jest/globals';
import { BadRequestException } from '@nestjs/common';

import { parseConditions } from './alert-conditions';
import { parseAlertText } from './alert-parser';

describe('parseAlertText', () => {
  it('reads the example: Data Analyst jobs around Trichy in the last 24 hours', () => {
    const r = parseAlertText('Show me Data Analyst jobs around Trichy posted in the last 24 hours.');
    expect(r.conditions).toEqual({
      postTypes: ['job_opening'],
      place: { cities: ['trichy'] },
      keywordsAll: ['data', 'analyst'],
    });
    // the time window is explained, not silently dropped
    expect(r.ignored).toEqual([expect.objectContaining({ level: 'info', reason: expect.stringContaining('after you save') })]);
    expect(r.understood.map((u) => u.kind)).toEqual(['category', 'place', 'words_all']);
    expect(r.suggestedName).toBe('Data Analyst jobs around Trichy posted in the last 24 hours');
  });

  it('reads a state, and events as hackathons and competitions with a note', () => {
    const r = parseAlertText('Hackathons happening in Tamil Nadu');
    expect(r.conditions).toEqual({ postTypes: ['hackathon'], place: { states: ['tamil nadu'] } });
    const events = parseAlertText('events in Kerala');
    expect(events.conditions.postTypes).toEqual(['hackathon', 'challenge_competition']);
    expect(events.ignored[0]).toMatchObject({ level: 'info', reason: expect.stringContaining('no separate "Event" category') });
  });

  it('puts skills and subjects into the words that must appear', () => {
    expect(parseAlertText('Data Analyst jobs requiring SQL and Python').conditions).toEqual({
      postTypes: ['job_opening'],
      keywordsAll: ['data', 'analyst', 'sql', 'python'],
    });
    expect(parseAlertText('Internship opportunities for Computer Science students').conditions).toEqual({
      postTypes: ['internship_opening'],
      keywordsAll: ['computer', 'science', 'students'],
    });
  });

  it('uses "or" to mean any of the words', () => {
    expect(parseAlertText('solar or wind projects').conditions).toEqual({
      postTypes: ['ug_stem_project', 'pg_project'],
      keywords: ['solar', 'wind'],
    });
  });

  it('reads hashtags and organisations I follow', () => {
    expect(parseAlertText('Posts related to #IoT by organisations I follow').conditions).toEqual({ tags: ['iot'], following: true });
  });

  it('reads a radius condition, and says clearly what it cannot do: near me and dates', () => {
    const km = parseAlertText('Opportunities posted by organisations within 50 km of Trichy');
    expect(km.conditions.near).toEqual({ city: 'trichy', withinKm: 50 });
    expect(km.understood).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'radius', values: ['50 km of trichy'] })]));

    const near = parseAlertText('jobs near me');
    expect(near.ignored).toEqual(expect.arrayContaining([expect.objectContaining({ level: 'unsupported', reason: expect.stringContaining('near me') })]));

    const deadline = parseAlertText('hackathons with deadline before 15 Dec 2026');
    expect(deadline.ignored).toEqual(expect.arrayContaining([expect.objectContaining({ level: 'unsupported', reason: expect.stringContaining('dates and deadlines') })]));
  });

  it('refuses text with nothing to look for, with a helpful message', () => {
    expect(() => parseAlertText('')).toThrow(BadRequestException);
    expect(() => parseAlertText('show me the new posts')).toThrow(/could not find anything/);
    expect(() => parseAlertText('within 50 km')).toThrow(/could not read the city/);
    expect(() => parseAlertText('x'.repeat(301))).toThrow(/under 300/);
  });

  it('only ever produces conditions that pass the normal check, even for hostile text', () => {
    for (const text of [
      "jobs'; DROP TABLE users; --",
      '<script>alert(1)</script> hackathons',
      'jobs in 😀 Chennai ' + 'word '.repeat(30),
      'Data Analyst jobs around Trichy',
    ]) {
      const { conditions } = parseAlertText(text);
      expect(() => parseConditions(conditions)).not.toThrow();
    }
  });

  it('cuts a long suggested name at a word, within the 60 characters the server allows', () => {
    const { suggestedName } = parseAlertText('Data Analyst jobs requiring SQL or Python around Trichy posted in the last 24 hours');
    expect(suggestedName.length).toBeLessThanOrEqual(60);
    expect(suggestedName.endsWith('...')).toBe(true);
    expect(suggestedName).toBe('Data Analyst jobs requiring SQL or Python around Trichy...');
  });

  it('keeps a short-code word like "up" from becoming a state', () => {
    expect(parseAlertText('jobs up north').conditions.place).toBeUndefined();
  });

  it('reads the five example sentences', () => {
    expect(parseAlertText('Data Analyst jobs around Trichy').conditions).toEqual({ postTypes: ['job_opening'], place: { cities: ['trichy'] }, keywordsAll: ['data', 'analyst'] });
    expect(parseAlertText('Python Developer jobs in Chennai').conditions).toEqual({ postTypes: ['job_opening'], place: { cities: ['chennai'] }, keywordsAll: ['python', 'developer'] });
    expect(parseAlertText('Remote Data Engineering opportunities').conditions).toEqual({ keywordsAll: ['remote', 'data', 'engineering'] });
    expect(parseAlertText('Hackathons in Tamil Nadu').conditions).toEqual({ postTypes: ['hackathon'], place: { states: ['tamil nadu'] } });
    expect(parseAlertText('Internship opportunities for freshers').conditions).toEqual({ postTypes: ['internship_opening'], keywordsAll: ['freshers'] });
  });

  it('shows skills as skills, and treats "or" as OR and the rest as AND', () => {
    const r = parseAlertText('Data Analyst jobs requiring SQL or Python');
    expect(r.conditions).toEqual({ postTypes: ['job_opening'], keywordsAll: ['data', 'analyst'], keywords: ['sql', 'python'] });
    expect(r.understood).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'words_all', values: ['data', 'analyst'] }),
        expect.objectContaining({ kind: 'skills', label: 'Skills (any of)', values: ['sql', 'python'] }),
      ]),
    );
    expect(parseAlertText('jobs needing SQL and Python and Power BI').understood).toEqual(
      expect.arrayContaining([expect.objectContaining({ kind: 'skills', label: 'Skills (all of)', values: ['sql', 'python', 'powerbi'] })]),
    );
  });

  it('lets several cities or states stand as OR', () => {
    expect(parseAlertText('jobs in Chennai or Madurai').conditions.place).toEqual({ cities: ['chennai', 'madurai'] });
    expect(parseAlertText('hackathons in Kerala and Karnataka').conditions.place).toEqual({ states: ['kerala', 'karnataka'] });
  });

  it('explains "posted in the last 24 hours" as already satisfied, and reads distance matching as a radius', () => {
    const r = parseAlertText('Data Analyst jobs around Trichy posted in the last 24 hours');
    expect(r.ignored.find((i) => i.reason.includes('after you save'))).toMatchObject({ level: 'info' });
    const km = parseAlertText('jobs within 50 km of Trichy');
    expect(km.conditions.near).toEqual({ city: 'trichy', withinKm: 50 });
    expect(km.ignored.find((i) => i.level === 'unsupported')).toBeUndefined();
  });
});

