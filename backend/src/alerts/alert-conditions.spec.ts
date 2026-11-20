import { describe, expect, it } from '@jest/globals';
import { BadRequestException } from '@nestjs/common';

import {
  type AlertConditions,
  type PostFacts,
  anchorsFor,
  cityOf,
  facetsOf,
  matches,
  parseConditions,
  wordsOf,
} from './alert-conditions';

const SCHOOL = '11111111-1111-4111-8111-111111111111';
const ORG = '22222222-2222-4222-8222-222222222222';

const post = (over: Partial<PostFacts> = {}, author: Partial<PostFacts['author']> = {}): PostFacts => ({
  postType: 'hackathon',
  tags: new Set(['agritech', 'iot']),
  words: wordsOf('Smart irrigation hackathon', 'solar powered controller'),
  place: { city: 'chennai', state: 'tamil nadu' },
  byPage: false,
  author: {
    public: true,
    schoolIds: new Set([SCHOOL]),
    orgIds: new Set([ORG]),
    city: 'chennai',
    roles: new Set(['student']),
    skills: new Set(['python', 'embedded systems']),
    ...author,
  },
  ...over,
});

describe('parseConditions', () => {
  it('stores lists lower-cased and de-duplicated, and strips a leading # from tags', () => {
    expect(parseConditions({ tags: ['#AgriTech', 'agritech', 'IoT'], skills: ['Python'] })).toEqual({
      tags: ['agritech', 'iot'],
      skills: ['python'],
    });
  });

  it('takes the first part of a city and lets "my school" stand alone', () => {
    expect(parseConditions({ city: { names: ['Chennai, Tamil Nadu'] }, school: { me: true } })).toEqual({
      city: { names: ['chennai'] },
      school: { me: true },
    });
  });

  it.each<[unknown, string]>([
    [{}, 'no condition'],
    [{ colour: ['red'] }, 'an unknown condition'],
    [{ school: { ids: ['not-a-uuid'] } }, 'a school that is not an id'],
    [{ school: {} }, 'a school with neither "my school" nor an id'],
    [{ org: { ids: [] } }, 'an empty organisation list'],
    [{ postTypes: ['not_a_type'] }, 'an unknown post type'],
    [{ roles: ['wizard'] }, 'an unknown role'],
    [{ keywords: ['two words'] }, 'a keyword with a space'],
    [{ keywords: ['ab'] }, 'a keyword under three letters'],
    [{ tags: Array.from({ length: 11 }, (_, i) => 't' + i) }, 'more than ten tags'],
    [{ tags: ['x'.repeat(41)] }, 'a tag over 40 characters'],
    [{ tags: [1] }, 'a tag that is not text'],
    ['tags', 'conditions that are not an object'],
  ])('refuses %j (%s)', (input) => {
    expect(() => parseConditions(input)).toThrow(BadRequestException);
  });
});

describe('anchorsFor', () => {
  it('picks the most selective condition, so a school beats a post type', () => {
    const c: AlertConditions = { school: { ids: [SCHOOL] }, postTypes: ['hackathon'], tags: ['iot'] };
    expect(anchorsFor(c)).toEqual([{ facet: 'school', value: SCHOOL }]);
    expect(anchorsFor({ postTypes: ['hackathon', 'thesis'] })).toEqual([
      { facet: 'type', value: 'hackathon' },
      { facet: 'type', value: 'thesis' },
    ]);
  });

  it('follows the order school, org, tag, keyword, skill, city, role, type', () => {
    expect(anchorsFor({ org: { ids: [ORG] }, tags: ['x'] })[0]?.facet).toBe('org');
    expect(anchorsFor({ tags: ['iot'], keywords: ['solar'] })[0]?.facet).toBe('tag');
    expect(anchorsFor({ skills: ['python'], city: { names: ['chennai'] } })[0]?.facet).toBe('skill');
    expect(anchorsFor({ city: { names: ['chennai'] }, roles: ['student'] })[0]?.facet).toBe('city');
  });
});

describe('matches', () => {
  it('needs every condition to hold', () => {
    const c: AlertConditions = { org: { ids: [ORG] }, school: { ids: [SCHOOL] }, postTypes: ['hackathon'] };
    expect(matches(c, post())).toBe(true);
    expect(matches(c, post({ postType: 'thesis' }))).toBe(false);
    expect(matches(c, post({}, { orgIds: new Set() }))).toBe(false);
    expect(matches(c, post({}, { schoolIds: new Set(['33333333-3333-4333-8333-333333333333']) }))).toBe(false);
  });

  it('matches "someone from this organisation who studied at my school" - the example case', () => {
    const c: AlertConditions = { org: { ids: [ORG] }, school: { me: true, ids: [SCHOOL] } };
    expect(matches(c, post())).toBe(true);
  });

  it('matches tags, words, skills, city and personas', () => {
    expect(matches({ tags: ['iot'] }, post())).toBe(true);
    expect(matches({ tags: ['robotics'] }, post())).toBe(false);
    expect(matches({ keywords: ['irrigation'] }, post())).toBe(true);
    expect(matches({ keywords: ['irrigat'] }, post())).toBe(false); // whole words only
    expect(matches({ skills: ['python'] }, post())).toBe(true);
    expect(matches({ city: { names: ['chennai'] } }, post())).toBe(true);
    expect(matches({ city: { names: ['pune'] } }, post())).toBe(false);
    expect(matches({ roles: ['mentor'] }, post())).toBe(false);
  });

  it('never matches on who the author is when the author profile is not public', () => {
    const hidden = post({}, { public: false });
    for (const c of [
      { school: { ids: [SCHOOL] } },
      { org: { ids: [ORG] } },
      { city: { names: ['chennai'] } },
      { roles: ['student'] },
      { skills: ['python'] },
      { postTypes: ['hackathon'], school: { ids: [SCHOOL] } },
    ] as AlertConditions[]) {
      expect(matches(c, hidden)).toBe(false);
    }
    // what is on the post itself is public either way
    expect(matches({ postTypes: ['hackathon'] }, hidden)).toBe(true);
    expect(matches({ tags: ['iot'] }, hidden)).toBe(true);
  });
});

describe('facetsOf', () => {
  it('offers the author facets only for a public profile', () => {
    const open = facetsOf(post()).map((f) => f.facet);
    expect(open).toEqual(expect.arrayContaining(['school', 'org', 'skill', 'role', 'city', 'type', 'tag', 'keyword']));

    const closed = facetsOf(post({}, { public: false })).map((f) => f.facet);
    expect(closed).not.toEqual(expect.arrayContaining(['school']));
    expect(closed).not.toContain('org');
    expect(closed).not.toContain('city');
    expect(closed).toEqual(expect.arrayContaining(['type', 'tag', 'keyword']));
  });
});

describe('small helpers', () => {
  it('reads the city from the first part of a location', () => {
    expect(cityOf('Chennai, Tamil Nadu')).toBe('chennai');
    expect(cityOf('  Pune ')).toBe('pune');
    expect(cityOf('')).toBeNull();
    expect(cityOf(null)).toBeNull();
  });

  it('takes words of 3 to 30 letters or digits, at most 80', () => {
    expect([...wordsOf('An AI app for the IoT')]).toEqual(['app', 'for', 'the', 'iot']);
    expect(wordsOf('word '.repeat(200) + Array.from({ length: 200 }, (_, i) => 'w' + i).join(' ')).size).toBeLessThanOrEqual(80);
  });
});

describe('place, following and keywordsAll', () => {
  it('stores a place as canonical names and refuses a state we do not know', () => {
    expect(parseConditions({ place: { cities: ['Tiruchirappalli', 'Madurai'], states: ['TamilNadu'] } })).toEqual({
      place: { cities: ['trichy', 'madurai'], states: ['tamil nadu'] },
    });
    expect(() => parseConditions({ place: { states: ['Atlantis'] } })).toThrow(BadRequestException);
    expect(() => parseConditions({ place: {} })).toThrow(BadRequestException);
    expect(() => parseConditions({ following: false })).toThrow(BadRequestException);
    expect(parseConditions({ following: true })).toEqual({ following: true });
  });

  it('matches the post\'s own place, by city or by state', () => {
    const inChennai = post({ place: { city: 'chennai', state: 'tamil nadu' } });
    expect(matches({ place: { cities: ['chennai'] } }, inChennai)).toBe(true);
    expect(matches({ place: { states: ['tamil nadu'] } }, inChennai)).toBe(true);
    expect(matches({ place: { cities: ['pune'] } }, inChennai)).toBe(false);
    expect(matches({ place: { cities: ['pune'], states: ['tamil nadu'] } }, inChennai)).toBe(true); // any of the two lists
    expect(matches({ place: { states: ['kerala'] } }, post({ place: { city: null, state: null } }))).toBe(false);
  });

  it('needs the person to follow the page, and the post to be by a page', () => {
    const byPage = post({ byPage: true });
    expect(matches({ following: true }, byPage, { follows: true })).toBe(true);
    expect(matches({ following: true }, byPage, { follows: false })).toBe(false);
    expect(matches({ following: true }, post(), { follows: true })).toBe(false);
  });

  it('wants all of keywordsAll, any of keywords', () => {
    const p = post({ words: wordsOf('Data analyst needed', 'SQL and Python skills') });
    expect(matches({ keywordsAll: ['data', 'analyst', 'sql'] }, p)).toBe(true);
    expect(matches({ keywordsAll: ['data', 'tableau'] }, p)).toBe(false);
    expect(matches({ keywords: ['tableau', 'sql'] }, p)).toBe(true);
  });

  it('looks a rule up by the most selective thing, and finds it from the post\'s place', () => {
    expect(anchorsFor({ place: { cities: ['trichy'] }, postTypes: ['job_opening'] })).toEqual([{ facet: 'pcity', value: 'trichy' }]);
    expect(anchorsFor({ place: { states: ['kerala'] } })).toEqual([{ facet: 'pstate', value: 'kerala' }]);
    expect(anchorsFor({ keywordsAll: ['data', 'analyst'] })).toEqual([{ facet: 'keyword', value: 'analyst' }]);
    expect(anchorsFor({ following: true })).toEqual([{ facet: 'follow', value: '1' }]);
    const facets = facetsOf(post({ place: { city: 'trichy', state: 'tamil nadu' }, byPage: true }));
    expect(facets).toEqual(expect.arrayContaining([{ facet: 'pcity', value: 'trichy' }, { facet: 'pstate', value: 'tamil nadu' }, { facet: 'follow', value: '1' }]));
  });
});

describe('near (B.3 radius matching)', () => {
  it('stores a radius with a canonical city, and refuses an unknown city or bad radius', () => {
    expect(parseConditions({ near: { city: 'Tiruchirappalli', withinKm: 50 } })).toEqual({ near: { city: 'trichy', withinKm: 50 } });
    expect(parseConditions({ near: { city: 'chennai', withinKm: '20' } })).toEqual({ near: { city: 'chennai', withinKm: 20 } });
    expect(() => parseConditions({ near: { city: 'Atlantis', withinKm: 10 } })).toThrow(BadRequestException);
    expect(() => parseConditions({ near: { city: 'trichy', withinKm: 0 } })).toThrow(BadRequestException);
    expect(() => parseConditions({ near: { city: 'trichy', withinKm: 9999 } })).toThrow(BadRequestException);
    expect(() => parseConditions({ near: { withinKm: 10 } })).toThrow(BadRequestException);
  });

  it('matches a post inside the radius and rejects one outside it', () => {
    // Trichy centre to Srirangam is ~9 km; Trichy to Chennai is ~320 km.
    const trichy = { lat: 10.7905, lng: 78.7047 };
    const srirangam = { lat: 10.8626, lng: 78.6860 };
    const chennai = { lat: 13.0827, lng: 80.2707 };
    const near = { near: { city: 'trichy', withinKm: 50 } };
    expect(matches(near, post({ place: { city: 'srirangam', state: 'tamil nadu', ...srirangam } }))).toBe(true);
    expect(matches(near, post({ place: { city: 'chennai', state: 'tamil nadu', ...chennai } }))).toBe(false);
    // No coordinates on the post: cannot prove distance, so no match.
    expect(matches(near, post({ place: { city: 'trichy', state: 'tamil nadu' } }))).toBe(false);
    expect(matches(near, post({ place: { city: 'trichy', state: 'tamil nadu', ...trichy } }))).toBe(true);
  });

  it('anchors a radius rule so a nearby city finds it', () => {
    const anchors = anchorsFor({ near: { city: 'trichy', withinKm: 50 } });
    expect(anchors).toContainEqual({ facet: 'near', value: 'trichy' });
    expect(anchors).toEqual(expect.arrayContaining([{ facet: 'pcity', value: 'trichy' }, { facet: 'pcity', value: 'srirangam' }]));
    expect(anchors).not.toContainEqual(expect.objectContaining({ value: 'chennai' }));
    const facets = facetsOf(post({ place: { city: 'srirangam', state: 'tamil nadu', lat: 10.8626, lng: 78.6860 } }));
    expect(facets).toEqual(expect.arrayContaining([{ facet: 'pcity', value: 'srirangam' }]));
  });
});
