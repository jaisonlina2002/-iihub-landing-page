import {
  cardView, detailErrors, displayValue, fieldText, isEmail, isPatented, joinMulti,
  isNdaGatedDetails, parsePersonEntries, PATENT_DETAIL_FIELDS, patentDetailsOf, schemaFor, splitMulti,
  SINGLE_PERSON_KEYS, TEAM_MEMBER_KEYS,
  TYPE_ORDER, type FieldDef,
} from './post-schema';

const field = (typeId: string, key: string): FieldDef => {
  const f = schemaFor(typeId).fields.find((x) => x.key === key);
  if (!f) throw new Error(`no field ${typeId}.${key}`);
  return f;
};

describe('Internship stipend: a flexible amount or range', () => {
  it('is no longer a number with a ₹15,000 floor', () => {
    const stipend = field('internship_opening', 'stipend');
    expect(stipend.kind).toBe('text');
    expect(stipend.min).toBeUndefined();
    expect(stipend.hint ?? '').not.toMatch(/15,000/);
  });

  it('accepts any amount or a range, and still requires a value to publish', () => {
    for (const value of ['8000', '10,000 – 20,000', '12k–18k']) {
      expect(detailErrors('internship_opening', { stipend: value }).stipend).toBeUndefined();
    }
    expect(detailErrors('internship_opening', { stipend: '' }).stipend).toMatch(/required/);
  });

  it('shows a bare amount as money and a range as typed', () => {
    const stipend = field('internship_opening', 'stipend');
    expect(displayValue(stipend, '35000')).toBe('₹35,000');
    expect(displayValue(stipend, '10,000 – 20,000')).toBe('₹10,000 – 20,000');
    expect(displayValue(stipend, '₹12,000')).toBe('₹12,000');
  });
});

describe('Application link or email (internship and job openings)', () => {
  it('accepts a link or an email address, and rejects anything else', () => {
    for (const type of ['internship_opening', 'job_opening']) {
      expect(detailErrors(type, { applyLink: 'https://acme.example/apply' }).applyLink).toBeUndefined();
      expect(detailErrors(type, { applyLink: 'careers@acme.example' }).applyLink).toBeUndefined();
      expect(detailErrors(type, { applyLink: 'call us' }).applyLink).toMatch(/link \(https:\/\/…\) or an email/);
    }
  });

  it('keeps other link fields link-only', () => {
    expect(detailErrors('freelance_gig', { applyLink: 'gigs@acme.example' }).applyLink).toMatch(/http:\/\/ or https:\/\//);
  });

  it('turns an email into an "Apply by email" mail link on the card, and keeps links as before', () => {
    expect(cardView('internship_opening', { applyLink: 'careers@acme.example' }).cta).toEqual({
      label: 'Apply by email',
      href: 'mailto:careers@acme.example',
    });
    expect(cardView('job_opening', { applyLink: 'https://acme.example/apply' }).cta).toEqual({
      label: 'Apply now',
      href: 'https://acme.example/apply',
    });
    expect(displayValue(field('job_opening', 'applyLink'), 'careers@acme.example')).toBe('careers@acme.example');
  });

  it('recognises email addresses', () => {
    expect(isEmail('hr@acme.co.in')).toBe(true);
    expect(isEmail('mailto:hr@acme.co.in')).toBe(false);
    expect(isEmail('hr @acme.in')).toBe(false);
  });
});

describe('Startup idea: Looking for takes several picks', () => {
  it('is a multi-select saved as one comma-joined string', () => {
    expect(field('startup_idea', 'lookingFor').multiple).toBe(true);
    expect(joinMulti(['Tech lead', 'Funding'])).toBe('Tech lead, Funding');
    expect(splitMulti('Tech lead, Funding, , Tech lead')).toEqual(['Tech lead', 'Funding']);
  });

  it('shows every pick on the card', () => {
    const view = cardView('startup_idea', { lookingFor: 'Tech lead, Funding', market: 'Farmers', stage: 'Idea' });
    expect(view.stats.find((s) => s.key === 'lookingFor')?.value).toBe('Tech lead, Funding');
  });
});

describe('Every filled field reaches the published post', () => {
  const sample = (field: FieldDef): string => {
    if (field.kind === 'date' || field.kind === 'datetime') return '2026-12-31';
    if (field.kind === 'map') return 'https://maps.example.com/?q=IIT+Madras';
    if (field.kind === 'availability') return 'Mon–Fri, 10:00–17:00';
    if (field.kind === 'url') return field.acceptsEmail ? 'hr@example.com' : 'https://example.com/resource';
    if (field.kind === 'number') return '5';
    if (field.options?.length) {
      const first = field.options[0];
      return typeof first === 'string' ? first : first.value;
    }
    return `value-${field.key}`;
  };

  it('keeps the fields of all 16 types in the card view', () => {
    expect(TYPE_ORDER).toHaveLength(16);
    for (const type of TYPE_ORDER) {
      const schema = schemaFor(type);
      const details = Object.fromEntries(schema.fields.map((f) => [f.key, sample(f)]));
      const view = cardView(type, details);
      // These already have a dedicated slot on the post; everything else is a fact.
      const slotted = new Set<string>([
        ...(schema.card.stats ?? []),
        ...(schema.card.sub ? [schema.card.sub] : []),
        ...(schema.card.lead ? [schema.card.lead] : []),
        ...(schema.card.badge ? [schema.card.badge] : []),
        ...(schema.card.deadline ? [schema.card.deadline.key] : []),
        ...(schema.card.cta ?? []).map((c) => c.key),
        ...(schema.bodyField ? [schema.bodyField] : []),
        ...TEAM_MEMBER_KEYS,
      ]);
      for (const field of schema.fields) {
        if (slotted.has(field.key)) continue;
        const fact = view.facts.find((f) => f.key === field.key);
        if (!fact) throw new Error(`${type}.${field.key} is missing from the card`);
        const expected = displayValue(field, details[field.key]);
        if (fact.value !== expected) throw new Error(`${type}.${field.key}: expected ${expected}, got ${fact.value}`);
      }
    }
  });

  it('gives every project type the same required IP protection and Content access choices', () => {
    const ug = schemaFor('ug_stem_project').fields;
    for (const t of ['pg_project', 'thesis', 'research_paper', 'startup_idea', 'startup_venture', 'problem_statement']) {
      for (const key of ['ipProtection', 'accessPolicy']) {
        const f = schemaFor(t).fields.find((x) => x.key === key);
        expect(f).toEqual(expect.objectContaining({ kind: 'select', required: true }));
        expect(f?.options).toEqual(ug.find((x) => x.key === key)?.options);
      }
    }
  });

  it('keeps a secondary CTA link visible when the primary CTA wins', () => {
    const view = cardView('challenge_competition', {
      registerLink: 'https://register.example/2026',
      briefs: 'https://briefs.example/problems',
    });
    expect(view.cta).toEqual({ label: 'Register', href: 'https://register.example/2026' });
    const briefs = view.facts.find((f) => f.key === 'briefs');
    expect(briefs?.value).toBe('briefs.example');
  });

  it('shows a problem brief’s technical constraints and evaluation criteria', () => {
    const view = cardView('problem_statement', {
      constraints: 'Under 500 g and 5 W',
      criteria: 'Accuracy above 90% on field samples',
    });
    expect(view.facts).toEqual(expect.arrayContaining([
      { key: 'constraints', label: 'Technical constraints', value: 'Under 500 g and 5 W' },
      { key: 'criteria', label: 'Evaluation criteria', value: 'Accuracy above 90% on field samples' },
    ]));
  });
});

describe('structured person fields', () => {
  const people = JSON.stringify([
    { userId: 'account-id', name: 'Rohan Sharma', username: 'rohan.s', email: 'private@example.test' },
    { name: 'Meera Iyer', organisation: 'IISc', role: 'Advisor', email: 'meera@example.test' },
  ]);

  it.each([
    ['ug_stem_project', 'mentor', false],
    ['pg_project', 'guide', true],
    ['thesis', 'supervisor', true],
    ['research_paper', 'coauthors', true],
  ] as const)('reads %s.%s as names and validates its required state', (typeId, key, required) => {
    const definition = field(typeId, key);
    expect(definition.personMode).toBe(key === 'coauthors' ? 'list' : 'single');
    expect(definition.required).toBe(required);
    expect(displayValue(definition, people)).toBe('Rohan Sharma, Meera Iyer');
    expect(fieldText(typeId, { [key]: people }, key)).toBe('Rohan Sharma, Meera Iyer');
    expect(fieldText(typeId, { [key]: 'Dr. K. Venkataraman (IISc)' }, key)).toBe('Dr. K. Venkataraman');
    if (required) expect(detailErrors(typeId, { [key]: '[]' })[key]).toMatch(/required/);
    else expect(detailErrors(typeId, { [key]: '[]' })[key]).toBeUndefined();
  });

  it('parses old comma-separated values as person entries', () => {
    expect(parsePersonEntries('Dr. K. Venkataraman (IISc), Asha Rao')).toEqual([
      { name: 'Dr. K. Venkataraman', role: 'IISc' },
      { name: 'Asha Rao', role: undefined },
    ]);
  });

  it('shows person names, never serialized JSON, in the card view', () => {
    const mentor = cardView('ug_stem_project', { mentor: people }).lead;
    const guide = cardView('pg_project', { guide: people }).lead;
    const supervisor = cardView('thesis', { supervisor: people }).lead;
    const coauthors = cardView('research_paper', { coauthors: people }).lead;
    for (const fact of [mentor, guide, supervisor, coauthors]) {
      expect(fact?.value).toBe('Rohan Sharma, Meera Iyer');
      expect(fact?.value).not.toContain('userId');
      expect(fact?.value).not.toContain('private@example.test');
    }
  });

  it('keeps only single-person keys in the single-person mode', () => {
    expect(SINGLE_PERSON_KEYS).toEqual(['mentor', 'guide', 'supervisor']);
  });
});

describe('Event: a venture & innovation event', () => {
  it('asks for the full field set and requires only publish-critical fields', () => {
    const keys = schemaFor('event').fields.map((f) => f.key);
    expect(keys).toEqual([
      'organiser', 'eventType', 'startDate', 'endDate', 'mode', 'venue', 'mapLink',
      'agenda', 'speakers', 'entryFee', 'seats', 'registerBy', 'registerLink',
    ]);

    const errors = detailErrors('event', {
      organiser: 'IIT Madras',
      eventType: 'Demo Day',
      startDate: '2026-12-01',
      mode: 'Hybrid',
      agenda: 'Pitches and demos',
      registerLink: 'https://example.test/register',
    });
    expect(errors).toEqual({}); // optional fields (endDate, venue, speakers, fee, seats, registerBy) are fine empty

    expect(detailErrors('event', {}).registerLink).toMatch(/required/);
    expect(detailErrors('event', { registerLink: 'call us' }).registerLink).toMatch(/http/);
  });

  it('shows event type, date and venue on the card, a Register CTA and a register-by deadline', () => {
    const view = cardView('event', {
      organiser: 'IIT Madras',
      eventType: 'Demo Day',
      startDate: '2026-12-01',
      mode: 'Hybrid',
      venue: 'Chennai',
      registerLink: 'https://example.test/register',
      registerBy: '2026-11-25',
    });
    expect(view.stats.map((s) => s.key)).toEqual(['eventType', 'startDate', 'venue']);
    expect(view.cta).toEqual({ label: 'Register', href: 'https://example.test/register' });
    expect(view.deadline).toMatchObject({ label: 'Register by' });
  });

  it('takes a start date with an optional time, and an end that is not before the start', () => {
    const base = { organiser: 'IIT Madras', eventType: 'Demo Day', mode: 'Hybrid', agenda: 'Demos', registerLink: 'https://example.test/r' };
    expect(detailErrors('event', { ...base, startDate: '2027-01-10T10:30' })).toEqual({});
    expect(detailErrors('event', { ...base, startDate: 'next friday' }).startDate).toMatch(/date/);
    // Same day, no end time: fine. An earlier day, or an earlier time that day: not.
    expect(detailErrors('event', { ...base, startDate: '2027-01-10T10:30', endDate: '2027-01-10' })).toEqual({});
    expect(detailErrors('event', { ...base, startDate: '2027-01-10', endDate: '2027-01-09' }).endDate).toBe('Ends must be after Starts.');
    expect(detailErrors('event', { ...base, startDate: '2027-01-10T10:30', endDate: '2027-01-10T09:00' }).endDate).toBe('Ends must be after Starts.');
  });

  it('shows a start time on the card, and the map location as a link', () => {
    const view = cardView('event', {
      eventType: 'Demo Day',
      startDate: '2027-01-10T14:30',
      venue: 'Chennai',
      mapLink: 'https://maps.example.com/?q=IIT+Madras',
    });
    expect(view.stats.find((s) => s.key === 'startDate')?.value).toBe('10 Jan 2027, 2:30 PM');
    const map = [...view.stats, ...view.facts].find((f) => f.key === 'mapLink');
    expect(map).toMatchObject({ value: 'Open in Maps', href: 'https://maps.example.com/?q=IIT+Madras' });
    expect(detailErrors('event', { mapLink: 'my place' }).mapLink).toMatch(/map link/);
  });

  it('renders the entry fee as money and the seats as a plain number', () => {
    expect(displayValue(field('event', 'entryFee'), '500')).toBe('₹500');
    expect(field('event', 'seats').kind).toBe('number');
    expect(field('event', 'eventType').options).toContain('Demo Day');
  });
});

describe('Patent record: collected when Patented, shown as public facts', () => {
  const full = {
    ipProtection: 'PATENTED',
    patentApplicationNumber: '1432/MUMNP/2010',
    patentGrantDate: '2016-04-01',
    patentTitle: 'A method of adapting the procedure for epidermal desensitization',
    patentNumber: '272455',
    patentApplicationStatus: 'Granted',
  };

  it('recognises Patented from IP protection only', () => {
    expect(isPatented({ ipProtection: 'PATENTED' })).toBe(true);
    expect(isPatented({ ipProtection: ' patented ' })).toBe(true);
    expect(isPatented({ ipProtection: 'PATENT_PENDING' })).toBe(false);
    // The old keys no longer count.
    expect(isPatented({ ip: 'Patented' })).toBe(false);
    expect(isPatented({ patentStatus: 'PATENTED' })).toBe(false);
    expect(isPatented(null)).toBe(false);
  });

  it('defines the five register fields with the right kinds and options', () => {
    expect(PATENT_DETAIL_FIELDS.map((f) => f.key)).toEqual([
      'patentApplicationNumber', 'patentGrantDate', 'patentTitle', 'patentNumber', 'patentApplicationStatus',
    ]);
    const status = PATENT_DETAIL_FIELDS.find((f) => f.key === 'patentApplicationStatus')!;
    expect(status.options).toEqual(['Granted', 'Published']);
  });

  it('reads the collected record in register order, skipping empty values', () => {
    expect(patentDetailsOf(full)).toEqual([
      { label: 'Application number', value: '1432/MUMNP/2010' },
      { label: 'Patent date of grant', value: '2016-04-01' },
      { label: 'Title of invention', value: 'A method of adapting the procedure for epidermal desensitization' },
      { label: 'Patent number', value: '272455' },
      { label: 'Application status', value: 'Granted' },
    ]);
    expect(patentDetailsOf({ ...full, patentGrantDate: '' }).map((x) => x.label)).not.toContain('Patent date of grant');
  });

  it('shows nothing for a post that is not patented', () => {
    expect(patentDetailsOf({ ...full, ipProtection: 'OPEN_SOURCE' })).toEqual([]);
    expect(patentDetailsOf(null)).toEqual([]);
  });
});

describe('Standard project fields', () => {
  const PROJECT_TYPES = ['ug_stem_project', 'pg_project', 'thesis', 'research_paper', 'startup_idea', 'startup_venture', 'problem_statement'];
  const OLD_KEYS = ['projectStatus', 'stage', 'productStage', 'publication', 'ip', 'patentStatus'];

  it('has the four standard fields on every project type', () => {
    for (const t of PROJECT_TYPES) {
      const keys = schemaFor(t).fields.map((f) => f.key);
      expect(keys).toContain('lifecycleStatus');
      expect(keys).toContain('projectStage');
      expect(keys).toContain('ipProtection');
      expect(keys).toContain('accessPolicy');
    }
  });

  it('does not inject universal fields into non-project types', () => {
    for (const t of ['event', 'hackathon', 'job_opening']) {
      const keys = schemaFor(t).fields.map((f) => f.key);
      expect(keys).not.toContain('lifecycleStatus');
      expect(keys).not.toContain('accessPolicy');
    }
  });

  it('gives each project type only its own stages', () => {
    const ug = schemaFor('ug_stem_project').fields.find((f) => f.key === 'projectStage')!;
    expect(ug.options).toContain('Prototype');
    expect(ug.options).not.toContain('Published');
    const paper = schemaFor('research_paper').fields.find((f) => f.key === 'projectStage')!;
    expect(paper.options).toContain('Published');
    expect(paper.options).not.toContain('Prototype');
  });

  it('has none of the old per-type status, stage or IP fields', () => {
    for (const t of PROJECT_TYPES) {
      const keys = schemaFor(t).fields.map((f) => f.key);
      for (const old of OLD_KEYS) expect(keys).not.toContain(old);
    }
  });

  it('isNdaGatedDetails honours accessPolicy only', () => {
    expect(isNdaGatedDetails({ accessPolicy: 'PUBLIC', ip: 'Ready for patent' })).toBe(false);
    expect(isNdaGatedDetails({ accessPolicy: 'NDA_REQUIRED' })).toBe(true);
    expect(isNdaGatedDetails({ accessPolicy: 'FOO' })).toBe(true);
    expect(isNdaGatedDetails({ accessPolicy: null })).toBe(true);
    expect(isNdaGatedDetails({ ip: 'Ready for patent' })).toBe(false);
  });

  // Parity with the API (backend post-visibility.ts PROJECT_STAGES_BY_TYPE and
  // the LIFECYCLE / IP / ACCESS value lists): the composer must offer exactly
  // what the server accepts, or a saved choice is refused with a 400.
  const API_STAGES: Record<string, string[]> = {
    ug_stem_project: ['Idea', 'Development', 'Prototype', 'Testing', 'Completed'],
    pg_project: ['Research', 'Development', 'Analysis', 'Results', 'Completed'],
    thesis: ['Proposal', 'Research', 'Writing', 'Submitted', 'Completed'],
    research_paper: ['Research', 'Drafting', 'Submitted', 'Published'],
    startup_idea: ['Idea', 'Validation', 'Planning', 'Prototype'],
    startup_venture: ['Development', 'Alpha', 'Beta', 'Pilot', 'Launched'],
    problem_statement: ['Open', 'In Progress', 'Solution Proposed', 'Resolved'],
  };
  const option = (t: string, key: string) => schemaFor(t).fields.find((f) => f.key === key)?.options;
  // A choice field stores each option's code; compare the codes.
  const codes = (t: string, key: string) =>
    (option(t, key) ?? []).map((o) => (typeof o === 'string' ? o : o.value));

  it('offers each project type exactly the stages the API accepts for it', () => {
    for (const [t, stages] of Object.entries(API_STAGES)) expect(option(t, 'projectStage')).toEqual(stages);
  });

  it('offers exactly the lifecycle, IP and access values the API accepts (no RESTRICTED yet)', () => {
    for (const t of PROJECT_TYPES) {
      expect(codes(t, 'lifecycleStatus')).toEqual(['IN_PROGRESS', 'ON_HOLD', 'COMPLETED', 'CANCELLED']);
      expect(codes(t, 'ipProtection')).toEqual(['NONE', 'COPYRIGHT', 'TRADE_SECRET', 'PATENT_PENDING', 'PATENTED', 'OPEN_SOURCE']);
      expect(codes(t, 'accessPolicy')).toEqual(['PUBLIC', 'NDA_REQUIRED']);
    }
  });

  it('has each standard field once, required, with status + stage just before IP + access', () => {
    for (const t of PROJECT_TYPES) {
      const keys = schemaFor(t).fields.map((f) => f.key);
      for (const k of ['lifecycleStatus', 'projectStage', 'ipProtection', 'accessPolicy']) {
        expect(keys.filter((key) => key === k)).toHaveLength(1);
        expect(schemaFor(t).fields.find((f) => f.key === k)?.required).toBe(true);
      }
      const at = keys.indexOf('lifecycleStatus');
      expect(keys.slice(at, at + 4)).toEqual(['lifecycleStatus', 'projectStage', 'ipProtection', 'accessPolicy']);
      // The type's own fields are still there.
      expect(keys.length).toBeGreaterThan(4);
    }
  });

  it('shows the labels, not the stored codes, on a card', () => {
    const view = cardView('ug_stem_project', { ipProtection: 'PATENT_PENDING', projectStage: 'Testing' });
    expect(view.badge).toBe('Patent pending');
    expect(fieldText('ug_stem_project', { lifecycleStatus: 'ON_HOLD' }, 'lifecycleStatus')).toBe('On hold');
    expect(fieldText('ug_stem_project', { accessPolicy: 'NDA_REQUIRED' }, 'accessPolicy')).toBe('NDA required');
  });

  it('gates exactly like the API: accessPolicy only, fail closed when present, open when absent', () => {
    expect(isNdaGatedDetails({ accessPolicy: 'public' })).toBe(false);
    expect(isNdaGatedDetails({ accessPolicy: ' nda_required ' })).toBe(true);
    expect(isNdaGatedDetails({ accessPolicy: '' })).toBe(true);
    expect(isNdaGatedDetails({ accessPolicy: '   ' })).toBe(true);
    expect(isNdaGatedDetails({ accessPolicy: 'RESTRICTED' })).toBe(true);
    expect(isNdaGatedDetails({ accessPolicy: 'PUBLIC', patentStatus: 'patented' })).toBe(false);
    expect(isNdaGatedDetails({ patentStatus: 'patented' })).toBe(false);
    expect(isNdaGatedDetails({ ip: 'Ready for patent' })).toBe(false);
    expect(isNdaGatedDetails({})).toBe(false);
    // ipProtection alone does not gate, as on the API.
    expect(isNdaGatedDetails({ ipProtection: 'PATENTED' })).toBe(false);
  });
});

describe('internship stipend formatting', () => {
  it('shows Unpaid for Nil, nil, 0, none and ₹0, and keeps ranges', () => {
    for (const raw of ['Nil', 'nil', '0', 'none', '₹0']) {
      expect(fieldText('internship_opening', { stipend: raw }, 'stipend')).toBe('Unpaid');
    }
    expect(fieldText('internship_opening', { stipend: '10,000 – 20,000' }, 'stipend')).toBe('₹10,000 – 20,000');
  });
});
