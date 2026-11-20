import {
  ALL_FIELDS,
  POPULAR_SKILLS,
  SKILL_GROUPS,
  groupSkills,
  searchSkills,
} from './skillCatalog';

const everySkill = SKILL_GROUPS.flatMap((group) => group.skills);

describe('skill catalogue', () => {
  it('covers many fields with a unique name for every skill', () => {
    expect(SKILL_GROUPS.length).toBeGreaterThanOrEqual(25);

    const names = everySkill.map((name) => name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
  });

  it('has the fields the platform actually serves, not only software', () => {
    const domains = SKILL_GROUPS.map((group) => group.domain).join(' ');
    for (const field of [
      'Mechanical',
      'Chemical',
      'Civil',
      'Electrical',
      'Electronics',
      'Pharmaceutical',
      'Agriculture',
      'Law',
      'Design',
      'Soft Skills',
    ]) {
      expect(domains).toContain(field);
    }

    expect(everySkill).toEqual(
      expect.arrayContaining([
        'Thermodynamics',
        'Distillation',
        'STAAD Pro',
        'HAZOP',
        'Pharmacovigilance',
        'Interpersonal Skills',
      ]),
    );
  });

  it('only shows real skills in the popular list', () => {
    for (const name of POPULAR_SKILLS) {
      expect(everySkill).toContain(name);
    }
  });

  it('answers a mechanical and a chemical search', () => {
    expect(searchSkills('thermo')[0]).toMatchObject({
      name: 'Thermodynamics',
      domain: 'Mechanical Engineering',
    });
    expect(searchSkills('distil')[0]).toMatchObject({
      name: 'Distillation',
      domain: 'Chemical & Process Engineering',
    });
  });

  it('finds the acronym people type', () => {
    expect(searchSkills('fea').map((skill) => skill.name)).toContain(
      'Finite Element Analysis',
    );
    expect(searchSkills('hazop')[0].name).toBe('HAZOP');
  });

  it('filters by field and leaves out skills already added', () => {
    const result = searchSkills('', 'Chemical & Process Engineering', ['HAZOP']);

    expect(result.length).toBeGreaterThan(5);
    expect(
      result.every((skill) => skill.domain === 'Chemical & Process Engineering'),
    ).toBe(true);
    expect(result.map((skill) => skill.name)).not.toContain('HAZOP');
  });

  it('groups the cross-field popular list without losing a skill', () => {
    const groups = groupSkills(searchSkills('', ALL_FIELDS));
    const total = groups.reduce((count, group) => count + group.skills.length, 0);

    expect(groups.length).toBeGreaterThan(3);
    expect(total).toBe(POPULAR_SKILLS.length);
  });
});
