import { publicDetails } from './feed.service';
import {
  PERSON_KEYS,
  publicPeople,
  sanitisePeople,
  SINGLE_PERSON_KEYS,
  PEOPLE_MAX,
  PersonFieldsError,
} from './team-members';

const ID = '11111111-2222-4333-8444-555555555555';

describe('person fields', () => {
  it('keeps platform members by account id and outside people by their own details', () => {
    const list = sanitisePeople(
      JSON.stringify([
        { userId: ID, name: 'typed name is replaced on save' },
        { name: '  Dr. R.  Kumar ', organisation: 'IISc', role: 'Advisor', email: 'R.Kumar@IISc.ac.in' },
      ]),
    );
    expect(list).toEqual([
      { userId: ID, name: 'typed name is replaced on save' },
      { name: 'Dr. R. Kumar', organisation: 'IISc', role: 'Advisor', email: 'r.kumar@iisc.ac.in' },
    ]);
  });

  it('drops duplicates: the same account twice, or the same outside person twice', () => {
    const list = sanitisePeople(
      JSON.stringify([
        { userId: ID, name: 'A' },
        { userId: ID.toUpperCase(), name: 'A' },
        { name: 'Meera Iyer' },
        { name: 'meera iyer' },
        { name: 'Ravi', email: 'ravi@example.com' },
        { name: 'Ravi K', email: 'RAVI@example.com' },
      ]),
    );
    expect(list.map((m) => m.name)).toEqual(['A', 'Meera Iyer', 'Ravi']);
  });

  it('refuses a missing name, a bad email, a fake account id and an oversized list', () => {
    expect(() => sanitisePeople(JSON.stringify([{ name: ' ' }]))).toThrow(PersonFieldsError);
    expect(() => sanitisePeople(JSON.stringify([{ name: 'Ravi', email: 'not-an-email' }]))).toThrow('valid email');
    expect(() => sanitisePeople(JSON.stringify([{ userId: 'u1', name: 'X' }]))).toThrow('not found');
    const big = Array.from({ length: PEOPLE_MAX + 1 }, (_, i) => ({ name: `P${i}` }));
    expect(() => sanitisePeople(JSON.stringify(big))).toThrow(`at most ${PEOPLE_MAX}`);
    expect(() => sanitisePeople('[not json')).toThrow(PersonFieldsError);
  });

  it('shows the public names, roles and usernames only: never an email or an account id', () => {
    const stored = JSON.stringify([
      { userId: ID, name: 'Asha Rao', username: 'asha' },
      { name: 'Ravi', role: 'Advisor', organisation: 'IISc', email: 'ravi@example.com' },
    ]);
    const shown = JSON.parse(publicPeople(stored));
    expect(shown).toEqual([
      { name: 'Asha Rao', username: 'asha' },
      { name: 'Ravi', role: 'Advisor', organisation: 'IISc' },
    ]);
    expect(JSON.stringify(shown)).not.toContain('ravi@example.com');
    expect(JSON.stringify(shown)).not.toContain(ID);
  });

  it.each(PERSON_KEYS)('%s is sanitized and copied publicly without truncation or private fields', (key) => {
    const longPerson = {
      userId: ID,
      name: 'A'.repeat(120),
      username: 'platform-user',
      role: 'R'.repeat(80),
      organisation: 'O'.repeat(120),
      email: 'private@example.com',
    };
    const raw = JSON.stringify([longPerson]);
    const list = sanitisePeople(raw, ['mentor', 'guide', 'supervisor'].includes(key) ? 1 : undefined);
    expect(list[0]).toMatchObject({ userId: ID, name: 'A'.repeat(120) });

    const details = publicDetails({ [key]: raw, institution: 'IIT Madras' });
    const shown = JSON.parse(details[key]);
    expect(shown).toHaveLength(1);
    expect(details[key].length).toBeGreaterThan(300);
    expect(details[key]).not.toContain('@example.com');
    expect(details[key]).not.toContain(ID);
    expect(details.institution).toBe('IIT Madras');
  });

  it.each(PERSON_KEYS)('leaves legacy plain text in %s untouched', (key) => {
    const legacy = key === 'coauthors' || key === 'teamMembers'
      ? 'A, B'
      : 'Dr. K. Venkataraman (IISc)';
    expect(publicDetails({ [key]: legacy })[key]).toBe(legacy);
  });

  it.each(SINGLE_PERSON_KEYS)('refuses multiple people in %s', () => {
    expect(() => sanitisePeople(JSON.stringify([{ name: 'A' }, { name: 'B' }]), 1)).toThrow('at most one person');
  });
});
