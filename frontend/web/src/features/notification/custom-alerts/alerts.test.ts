import type { Alert, AlertList } from '../api/alerts';
import {
  defaultName,
  describeAlert,
  draftFromAlert,
  draftFromConditions,
  emptyDraft,
  hasConditions,
  titleCase,
  toConditions,
} from './alerts';

const labels: AlertList['labels'] = { school: { s1: 'IIT Madras' }, org: { o1: 'Acme Labs' } };

describe('toConditions', () => {
  it('keeps only what was chosen', () => {
    expect(toConditions(emptyDraft())).toEqual({});
    expect(hasConditions(toConditions(emptyDraft()))).toBe(false);
  });

  it('turns the builder into the server shape', () => {
    const draft = {
      ...emptyDraft(),
      postTypes: ['job_opening'],
      placeCities: ['trichy'],
      placeStates: ['tamil nadu'],
      following: true,
      keywordsAll: ['data', 'analyst'],
      keywords: ['solar'],
      tags: ['iot'],
      schoolMe: true,
      schools: [{ id: 's1', name: 'IIT Madras' }],
      orgs: [{ id: 'o1', name: 'Acme Labs' }],
      cityMe: true,
      cities: ['pune'],
      roles: ['student'],
      skills: ['python'],
    };
    expect(toConditions(draft)).toEqual({
      postTypes: ['job_opening'],
      place: { cities: ['trichy'], states: ['tamil nadu'] },
      following: true,
      keywordsAll: ['data', 'analyst'],
      keywords: ['solar'],
      tags: ['iot'],
      school: { me: true, ids: ['s1'] },
      org: { ids: ['o1'] },
      city: { me: true, names: ['pune'] },
      roles: ['student'],
      skills: ['python'],
    });
  });

  it('lets "my school" stand alone', () => {
    expect(toConditions({ ...emptyDraft(), schoolMe: true })).toEqual({ school: { me: true } });
  });
});

describe('email is only an extra', () => {
  it('starts off, and has no email-only mode in the builder', () => {
    expect(emptyDraft().email).toBe(false);
    expect(Object.keys(emptyDraft())).not.toContain('delivery');
  });
});

describe('describeAlert', () => {
  it('says the data analyst example in plain words', () => {
    expect(
      describeAlert({ postTypes: ['job_opening'], place: { cities: ['trichy'] }, keywordsAll: ['data', 'analyst'] }, labels),
    ).toBe('New job posts in Trichy, mentioning data, analyst');
  });

  it('names states, organisations I follow, tags and any-of words', () => {
    expect(describeAlert({ postTypes: ['hackathon'], place: { states: ['tamil nadu'] } }, labels)).toBe('New hackathon posts in Tamil Nadu');
    expect(describeAlert({ following: true, tags: ['iot'] }, labels)).toBe('New posts by organisations I follow, tagged #iot');
    expect(describeAlert({ keywords: ['solar', 'wind'] }, labels)).toBe('New posts, mentioning solar or wind');
  });

  it('still describes the author conditions', () => {
    expect(describeAlert({ org: { ids: ['o1'] }, school: { me: true, ids: ['s1'] } }, labels)).toBe(
      'New posts by people who studied at my school and work at Acme Labs',
    );
    expect(describeAlert({ school: { ids: ['s1'] }, city: { names: ['chennai'] }, roles: ['mentor'] }, labels)).toBe(
      'New posts by mentors who studied at IIT Madras and live in Chennai',
    );
  });

  it('shortens a long list', () => {
    expect(describeAlert({ tags: ['a', 'b', 'c', 'd'] }, labels)).toBe('New posts, tagged #a, #b or 2 more');
  });
});

describe('defaultName', () => {
  it('uses the sentence, cut to the 60 characters the server allows', () => {
    const long = defaultName({ tags: ['alpha', 'beta'], keywords: ['gamma', 'delta'], skills: ['one', 'two'] }, labels);
    expect(long.length).toBeLessThanOrEqual(60);
    expect(long.endsWith('...')).toBe(true);
    expect(defaultName({ postTypes: ['hackathon'] }, labels)).toBe('New hackathon posts');
  });
});

describe('titleCase', () => {
  it('capitalises each word', () => {
    expect(titleCase('tamil nadu')).toBe('Tamil Nadu');
    expect(titleCase('trichy')).toBe('Trichy');
  });
});

describe('draftFromAlert', () => {
  const alert: Alert = {
    id: 'a1',
    name: 'Mine',
    enabled: true,
    bell: true,
    email: true,
    createdAt: '',
    originalQuery: 'Data Analyst jobs around Trichy',
    conditions: { school: { me: true, ids: ['s-mine'] }, org: { ids: ['o1'] }, city: { me: true, names: ['pune'] }, tags: ['iot'], place: { cities: ['trichy'] }, following: true, keywordsAll: ['data'] },
  };

  it('brings back the sentence, the delivery and the new conditions', () => {
    const draft = draftFromAlert(alert, labels);
    expect(draft).toMatchObject({
      name: 'Mine',
      text: 'Data Analyst jobs around Trichy',
      email: true,
      placeCities: ['trichy'],
      following: true,
      keywordsAll: ['data'],
      tags: ['iot'],
    });
  });

  it('keeps "my school" and "my city" as flags, not as the ids and names they stood for', () => {
    const draft = draftFromAlert(alert, labels);
    expect(draft).toMatchObject({ schoolMe: true, schools: [], cityMe: true, cities: [] });
    expect(draft.orgs).toEqual([{ id: 'o1', name: 'Acme Labs' }]);
  });

  it('brings back a picked school with its name', () => {
    const draft = draftFromConditions({ school: { ids: ['s1'] } }, labels);
    expect(draft.schools).toEqual([{ id: 's1', name: 'IIT Madras' }]);
    expect(draft.schoolMe).toBe(false);
  });
});
