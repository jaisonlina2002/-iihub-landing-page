import { POST_TYPE_DISPLAY_ORDER } from './post-form';
import {
  TYPE_SCHEMAS,
  cardView,
  detailErrors,
  detailsFromValues,
  displayValue,
  domainOfType,
  formatDate,
  isChoiceOptions,
  schemaFor,
  splitTeamMembers,
  teamMembersOf,
} from './post-schema';

describe('post type schemas: every type asks its own fields', () => {
  it('has a schema for each of the 15 types, and for no other', () => {
    expect(Object.keys(TYPE_SCHEMAS).sort()).toEqual([...POST_TYPE_DISPLAY_ORDER].sort());
  });

  it('gives no two types the same set of fields', () => {
    const signatures = Object.entries(TYPE_SCHEMAS).map(([id, s]) => [id, s.fields.map((f) => f.key).sort().join('|')]);
    const seen = new Map<string, string>();
    for (const [id, signature] of signatures) {
      expect([id, seen.get(signature)]).toEqual([id, undefined]);
      seen.set(signature, id);
    }
  });

  it('keeps types of the same domain different too (UG, PG, thesis and paper are not one form)', () => {
    const academic = ['ug_stem_project', 'pg_project', 'thesis', 'research_paper'].map((id) => new Set(schemaFor(id).fields.map((f) => f.key)));
    // Some fields may be shared (institution, the team list), but never most of them.
    for (let i = 0; i < academic.length; i++) {
      for (let j = i + 1; j < academic.length; j++) {
        const shared = Array.from(academic[i]).filter((k) => academic[j].has(k)).length;
        expect(shared).toBeLessThanOrEqual(3);
      }
    }
  });

  it('has 5 to 10 fields per type, unique keys, and at least 3 required ones', () => {
    for (const [id, schema] of Object.entries(TYPE_SCHEMAS)) {
      const keys = schema.fields.map((f) => f.key);
      expect([id, new Set(keys).size]).toEqual([id, keys.length]);
      expect(keys.length).toBeGreaterThanOrEqual(5);
      expect(keys.length).toBeLessThanOrEqual(10);
      expect(schema.fields.filter((f) => f.required).length).toBeGreaterThanOrEqual(3);
      expect(schema.schemaName).not.toBe('');
      expect(schema.blurb).not.toBe('');
    }
  });

  it('only card keys that exist: badge, stats, facts, deadline and links', () => {
    for (const [id, schema] of Object.entries(TYPE_SCHEMAS)) {
      const byKey = new Map(schema.fields.map((f) => [f.key, f]));
      const all = [
        ...(schema.card.badge ? [schema.card.badge] : []),
        ...schema.card.stats,
        ...(schema.card.facts ?? []),
        ...(schema.card.deadline ? [schema.card.deadline.key] : []),
        ...(schema.card.cta ?? []).map((c) => c.key),
      ];
      for (const key of all) expect([id, key, byKey.has(key)]).toEqual([id, key, true]);
      expect(schema.card.stats.length).toBeLessThanOrEqual(3);
      for (const c of schema.card.cta ?? []) expect([id, byKey.get(c.key)?.kind]).toEqual([id, 'url']);
      if (schema.card.deadline) expect([id, byKey.get(schema.card.deadline.key)?.kind]).toEqual([id, 'date']);
    }
  });

  it('puts every type in one of the four domains', () => {
    const domains = new Set(POST_TYPE_DISPLAY_ORDER.map((id) => domainOfType(id)));
    expect(domains).toEqual(new Set(['academic_research', 'ventures_innovation', 'talent_opportunities', 'ecosystem_enablement']));
    expect(domainOfType('made_up')).toBeNull();
  });

  it('gives selects plain options and choices a note each', () => {
    for (const schema of Object.values(TYPE_SCHEMAS)) {
      for (const f of schema.fields) {
        if (f.kind === 'select') expect(f.options && f.options.length > 1 && !isChoiceOptions(f.options)).toBe(true);
        if (f.kind === 'choice') expect(f.options && isChoiceOptions(f.options) && f.options.every((o) => o.note.length > 10)).toBe(true);
      }
    }
  });

  it('shares a few things between types where they fit (location, links, deadlines)', () => {
    expect(schemaFor('internship_opening').fields.map((f) => f.key)).toContain('location');
    expect(schemaFor('job_opening').fields.map((f) => f.key)).toContain('location');
    expect(schemaFor('lab_resource').fields.map((f) => f.key)).toContain('location');
  });

  it('gives an unknown type only a title and description, with no invented fields', () => {
    expect(schemaFor('made_up').fields).toEqual([]);
    expect(detailErrors('made_up', {})).toEqual({});
  });
});

describe('what a type needs before it can be published', () => {
  it('lists every empty required field of that type, and nothing a draft would need', () => {
    const errors = detailErrors('ug_stem_project', {});
    expect(Object.keys(errors).sort()).toEqual(['domain', 'institution', 'ip', 'projectStatus']);
    // Mentor and team members are optional: a solo project publishes clean.
    expect(errors.mentor).toBeUndefined();
    expect(errors.teamMembers).toBeUndefined();
    // The optional repository link is not in the list.
    expect(errors.repo).toBeUndefined();
  });

  it('asks a different set of required fields for another type', () => {
    expect(Object.keys(detailErrors('hackathon', {})).sort()).toEqual(['endDate', 'mode', 'organiser', 'registerLink', 'startDate', 'tracks']);
    expect(Object.keys(detailErrors('lab_resource', {})).sort()).toEqual(['booking', 'equipment', 'institute']);
  });

  it('treats blank text as empty and accepts a fully filled type', () => {
    expect(detailErrors('lab_resource', { institute: '   ', equipment: 'x', booking: 'Self-service' }).institute).toBeDefined();
    expect(detailErrors('lab_resource', { institute: 'IIT Madras', equipment: 'Keysight DSO', booking: 'Self-service' })).toEqual({});
  });

  it('holds an internship to the 15,000 a month minimum, and numbers to being numbers', () => {
    const base = { company: 'Acme', duration: '3 months', workMode: 'Hybrid', skills: 'STM32' };
    expect(detailErrors('internship_opening', { ...base, stipend: '9000' }).stipend).toMatch(/at least 15,000/);
    expect(detailErrors('internship_opening', { ...base, stipend: 'lots' }).stipend).toMatch(/must be a number/);
    expect(detailErrors('internship_opening', { ...base, stipend: '15000' })).toEqual({});
  });

  it('wants a full link where a link is asked for, but only when something is typed', () => {
    const base = { organiser: 'IIT', startDate: '2026-12-01', endDate: '2026-12-02', mode: 'Online', tracks: 'AI' };
    expect(detailErrors('hackathon', { ...base, registerLink: 'register here' }).registerLink).toMatch(/full link/);
    expect(detailErrors('hackathon', { ...base, registerLink: 'https://hack.example/r' })).toEqual({});
    // An optional link left empty is fine.
    expect(detailErrors('pg_project', { institution: 'IISc', specialisation: 'VLSI', guide: 'Dr A', projectStatus: 'Prototype' })).toEqual({});
  });

  it('keeps only the filled values of that type for the draft details', () => {
    expect(
      detailsFromValues('internship_opening', { company: ' Acme ', stipend: '20000', location: '', title: 'ignored', body: 'ignored', mentor: 'x' }),
    ).toEqual({ company: 'Acme', stipend: '20000' });
  });
});

describe('how a published post shows its details', () => {
  const today = new Date('2026-11-01T10:00:00');

  it('formats dates, money and links the way a person reads them', () => {
    expect(formatDate('2026-11-06')).toBe('6 Nov 2026');
    expect(formatDate('soon')).toBe('soon');
    const stipend = schemaFor('internship_opening').fields.find((f) => f.key === 'stipend')!;
    expect(displayValue(stipend, '35000')).toBe('₹35,000');
    const link = schemaFor('hackathon').fields.find((f) => f.key === 'registerLink')!;
    expect(displayValue(link, 'https://www.hack.example/register?x=1')).toBe('hack.example');
    const prize = schemaFor('hackathon').fields.find((f) => f.key === 'prize')!;
    expect(displayValue(prize, '5,00,000')).toBe('₹5,00,000');
    expect(displayValue(prize, '₹5,00,000')).toBe('₹5,00,000');
  });

  it('draws an internship with its stipend, duration, location, deadline and Apply button', () => {
    const view = cardView(
      'internship_opening',
      { company: 'Acme', duration: '6 months', stipend: '35000', workMode: 'On-site', location: 'Bengaluru', skills: 'STM32, ROS2', applyBy: '2026-12-28', applyLink: 'https://acme.example/jobs/1' },
      today,
    );
    expect(view.badge).toBe('On-site');
    expect(view.stats.map((s) => [s.label, s.value])).toEqual([
      ['Monthly stipend', '₹35,000'],
      ['Duration', '6 months'],
      ['Location', 'Bengaluru'],
    ]);
    expect(view.sub).toBe('Acme');
    // The company is the line under the author, so it is not repeated in the facts.
    expect(view.facts.map((f) => f.label)).toEqual(['Required skills']);
    expect(view.deadline).toEqual({ label: 'Apply by', value: '28 Dec 2026', past: false });
    expect(view.cta).toEqual({ label: 'Apply now', href: 'https://acme.example/jobs/1' });
  });

  it('draws a hackathon, a thesis and a lab differently from each other', () => {
    const hack = cardView('hackathon', { mode: 'Hybrid', prize: '5,00,000', startDate: '2026-12-01', teamSize: '2–4', registerLink: 'https://h.example/r' }, today);
    const thesis = cardView('thesis', { degree: 'Doctoral (PhD)', university: 'IIT KGP', supervisor: 'Dr R', defenceDate: '2026-05-10', archive: 'https://shodhganga.example/1' }, today);
    const lab = cardView('lab_resource', { booking: 'Self-service', fee: '500 per hour', availability: 'Mon–Fri', location: 'Block C', bookLink: 'https://lab.example/b' }, today);

    expect(hack.stats.map((s) => s.label)).toEqual(['Prize pool', 'Starts', 'Team size']);
    expect(thesis.stats.map((s) => s.label)).toEqual(['University', 'Supervisor', 'Defence date (viva voce)']);
    expect(lab.stats.map((s) => s.label)).toEqual(['Slot fee', 'Availability', 'Location']);
    expect([hack.cta?.label, thesis.cta?.label, lab.cta?.label]).toEqual(['Register', 'Read thesis', 'Book a slot']);
    expect(hack.stats[0].value).toBe('₹5,00,000');
    expect(thesis.badge).toBe('Doctoral (PhD)');
    expect(thesis.sub).toBe('IIT KGP');
    expect(thesis.lead).toEqual({ key: 'supervisor', label: 'Supervisor', value: 'Dr R' });
  });

  it('marks a passed deadline, and shows nothing for an empty field', () => {
    const view = cardView('funding_opportunity', { fundingType: 'Grant', grantSize: '10 – 50 lakh', deadline: '2026-10-01' }, today);
    expect(view.deadline?.past).toBe(true);
    expect(view.stats.map((s) => s.label)).toEqual(['Grant size', 'Application deadline']);
    expect(view.cta).toBeNull();
    expect(cardView('hackathon', {}, today)).toEqual({ sub: null, lead: null, badge: null, stats: [], facts: [], deadline: null, cta: null, layout: 'strip', steps: null, badgeLabel: null });
  });

  it('only offers a button for a real web link, and falls back to the next one', () => {
    expect(cardView('hackathon', { registerLink: 'javascript:alert(1)' }, today).cta).toBeNull();
    expect(cardView('challenge_competition', { briefs: 'https://b.example/briefs' }, today).cta).toEqual({ label: 'View briefs', href: 'https://b.example/briefs' });
    expect(cardView('challenge_competition', { briefs: 'https://b.example/briefs', registerLink: 'https://r.example/go' }, today).cta?.label).toBe('Register');
  });

  it('copes with a post that has no details or odd values', () => {
    expect(cardView('hackathon', null, today).stats).toEqual([]);
    expect(cardView('hackathon', { prize: 42, mode: { a: 1 } } as never, today).stats).toEqual([]);
    expect(cardView('made_up', { x: 'y' }, today)).toEqual({ sub: null, lead: null, badge: null, stats: [], facts: [], deadline: null, cta: null, layout: 'tiles', steps: null, badgeLabel: null });
  });
});

describe('team members: how a post’s collaborators are read', () => {
  it('asks for them on the project types, but never shows them on the feed card', () => {
    expect(TYPE_SCHEMAS.ug_stem_project.fields.map((f) => f.key)).toContain('teamMembers');
    expect(TYPE_SCHEMAS.pg_project.fields.map((f) => f.key)).toContain('teamMembers');
    // They stay off the card (stats/facts/lead are the only card fields) and
    // only the author & team panel reads them.
    const view = cardView('ug_stem_project', {
      institution: 'IIT Patna',
      domain: 'Agriculture',
      mentor: 'Dr K',
      projectStatus: 'Prototype',
      ip: 'Open source',
      teamMembers: 'Rohan Sharma (Mechatronics)',
    });
    expect(JSON.stringify([...view.stats, ...view.facts, view.lead])).not.toContain('Rohan');
  });

  it('splits "Name (Role), Name" and keeps a comma that belongs to the role', () => {
    expect(splitTeamMembers('Rohan Sharma (Mechatronics, IIT Patna), Vikram Malhotra')).toEqual([
      { name: 'Rohan Sharma', role: 'Mechatronics, IIT Patna' },
      { name: 'Vikram Malhotra', role: 'Team member' },
    ]);
    expect(splitTeamMembers('  Priya Nair (Firmware) ')).toEqual([{ name: 'Priya Nair', role: 'Firmware' }]);
    expect(splitTeamMembers('')).toEqual([]);
    expect(splitTeamMembers(' , , ')).toEqual([]);
  });

  it('reads teamMembers first, then the other name-list fields, and none when empty', () => {
    expect(teamMembersOf({ teamMembers: 'A (Lead), B', coauthors: 'Z' })).toEqual([
      { name: 'A', role: 'Lead' },
      { name: 'B', role: 'Team member' },
    ]);
    expect(teamMembersOf({ coauthors: 'Zoya Khan (Second author)' })).toEqual([
      { name: 'Zoya Khan', role: 'Second author' },
    ]);
    expect(teamMembersOf({ teamMembers: '   ' })).toEqual([]);
    expect(teamMembersOf({})).toEqual([]);
    expect(teamMembersOf(null)).toEqual([]);
    expect(teamMembersOf({ teamMembers: 42 } as never)).toEqual([]);
  });
});
