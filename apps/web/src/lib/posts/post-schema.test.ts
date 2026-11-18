import {
  cardView, detailErrors, displayValue, isEmail, isPatented, joinMulti,
  PATENT_DETAIL_FIELDS, patentDetailsOf, schemaFor, splitMulti, type FieldDef,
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
