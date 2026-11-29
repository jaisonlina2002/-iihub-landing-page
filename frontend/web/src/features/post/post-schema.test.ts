import {
  cardView, detailErrors, displayValue, fieldText, isEmail, isPatented, joinMulti,
  isNdaGatedDetails, PATENT_DETAIL_FIELDS, patentDetailsOf, schemaFor, splitMulti, TEAM_MEMBER_KEYS,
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
    if (field.kind === 'date') return '2026-12-31';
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

  it('gives PG projects an explicit IP status choice like UG STEM', () => {
    const pgIp = schemaFor('pg_project').fields.find((f) => f.key === 'ip');
    expect(pgIp).toEqual(expect.objectContaining({ label: 'IP protection status', kind: 'choice', required: true }));
    const ugIp = schemaFor('ug_stem_project').fields.find((f) => f.key === 'ip');
    expect(pgIp?.options).toEqual(ugIp?.options);
  });

  it('lets a research paper state IP status without making it mandatory', () => {
    const paperIp = schemaFor('research_paper').fields.find((f) => f.key === 'ip');
    expect(paperIp).toEqual(expect.objectContaining({ label: 'IP protection status', kind: 'choice', required: false }));
    const ugIp = schemaFor('ug_stem_project').fields.find((f) => f.key === 'ip');
    expect(paperIp?.options).toEqual(ugIp?.options);
  });

  it('lets a startup idea state IP status without making it mandatory', () => {
    const ideaIp = schemaFor('startup_idea').fields.find((f) => f.key === 'ip');
    expect(ideaIp).toEqual(expect.objectContaining({ label: 'IP protection status', kind: 'choice', required: false }));
    const ugIp = schemaFor('ug_stem_project').fields.find((f) => f.key === 'ip');
    expect(ideaIp?.options).toEqual(ugIp?.options);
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

  it('lets an incorporated venture state IP status without making it mandatory', () => {
    const ventureIp = schemaFor('startup_venture').fields.find((f) => f.key === 'ip');
    expect(ventureIp).toEqual(expect.objectContaining({ label: 'IP protection status', kind: 'choice', required: false }));
    const ugIp = schemaFor('ug_stem_project').fields.find((f) => f.key === 'ip');
    expect(ventureIp?.options).toEqual(ugIp?.options);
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

describe('Event: a venture & innovation event', () => {
  it('asks for the full field set and requires only publish-critical fields', () => {
    const keys = schemaFor('event').fields.map((f) => f.key);
    expect(keys).toEqual([
      'organiser', 'eventType', 'startDate', 'endDate', 'mode', 'venue',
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

  it('renders the entry fee as money and the seats as a plain number', () => {
    expect(displayValue(field('event', 'entryFee'), '500')).toBe('₹500');
    expect(field('event', 'seats').kind).toBe('number');
    expect(field('event', 'eventType').options).toContain('Demo Day');
  });
});

describe('Patent record: collected when Patented, shown as public facts', () => {
  const full = {
    ip: 'Patented',
    patentApplicationNumber: '1432/MUMNP/2010',
    patentGrantDate: '2016-04-01',
    patentTitle: 'A method of adapting the procedure for epidermal desensitization',
    patentNumber: '272455',
    patentApplicationStatus: 'Granted',
  };

  it('recognises Patented from either IP key', () => {
    expect(isPatented({ ip: 'Patented' })).toBe(true);
    expect(isPatented({ patentStatus: 'PATENTED' })).toBe(true);
    expect(isPatented({ ip: 'Ready for patent' })).toBe(false);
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
    expect(patentDetailsOf({ ...full, ip: 'Open source' })).toEqual([]);
    expect(patentDetailsOf(null)).toEqual([]);
  });
});

describe('Phase 1b universal project fields', () => {
  const PROJECT_TYPES = ['ug_stem_project', 'pg_project', 'thesis', 'research_paper', 'startup_idea', 'startup_venture', 'problem_statement'];

  it('injects the four universal fields into every project type', () => {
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

  it('isNdaGatedDetails honours accessPolicy', () => {
    expect(isNdaGatedDetails({ accessPolicy: 'PUBLIC', ip: 'Ready for patent' })).toBe(false);
    expect(isNdaGatedDetails({ accessPolicy: 'NDA_REQUIRED' })).toBe(true);
    expect(isNdaGatedDetails({ accessPolicy: 'FOO' })).toBe(true);
    expect(isNdaGatedDetails({ accessPolicy: null })).toBe(true);
    expect(isNdaGatedDetails({ ip: 'Ready for patent' })).toBe(true);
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

  it('offers each project type exactly the stages the API accepts for it', () => {
    for (const [t, stages] of Object.entries(API_STAGES)) expect(option(t, 'projectStage')).toEqual(stages);
  });

  it('offers exactly the lifecycle, IP and access values the API accepts (no RESTRICTED yet)', () => {
    for (const t of PROJECT_TYPES) {
      expect(option(t, 'lifecycleStatus')).toEqual(['IN_PROGRESS', 'ON_HOLD', 'COMPLETED', 'CANCELLED']);
      expect(option(t, 'ipProtection')).toEqual(['NONE', 'COPYRIGHT', 'TRADE_SECRET', 'PATENT_PENDING', 'PATENTED', 'OPEN_SOURCE']);
      expect(option(t, 'accessPolicy')).toEqual(['PUBLIC', 'NDA_REQUIRED']);
    }
  });

  it('injects each universal field once, keeps the type own fields, and leaves them optional', () => {
    for (const t of PROJECT_TYPES) {
      const keys = schemaFor(t).fields.map((f) => f.key);
      for (const k of ['lifecycleStatus', 'projectStage', 'ipProtection', 'accessPolicy']) {
        expect(keys.filter((key) => key === k)).toHaveLength(1);
        expect(schemaFor(t).fields.find((f) => f.key === k)?.required).toBe(false);
      }
      // The universal fields come after the type's own fields, which stay first.
      expect(keys.slice(-4)).toEqual(['lifecycleStatus', 'projectStage', 'ipProtection', 'accessPolicy']);
      expect(keys.length).toBeGreaterThan(4);
    }
  });

  it('gates exactly like the API: explicit policy first, fail closed, legacy only when the key is absent', () => {
    expect(isNdaGatedDetails({ accessPolicy: 'public' })).toBe(false);
    expect(isNdaGatedDetails({ accessPolicy: ' nda_required ' })).toBe(true);
    expect(isNdaGatedDetails({ accessPolicy: '' })).toBe(true);
    expect(isNdaGatedDetails({ accessPolicy: '   ' })).toBe(true);
    expect(isNdaGatedDetails({ accessPolicy: 'RESTRICTED' })).toBe(true);
    expect(isNdaGatedDetails({ accessPolicy: 'PUBLIC', patentStatus: 'patented' })).toBe(false);
    expect(isNdaGatedDetails({ patentStatus: 'patented' })).toBe(true);
    expect(isNdaGatedDetails({ ip: 'Open source' })).toBe(false);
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
