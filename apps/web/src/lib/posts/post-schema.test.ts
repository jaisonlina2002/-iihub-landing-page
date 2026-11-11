import { cardView, detailErrors, displayValue, isEmail, joinMulti, schemaFor, splitMulti, type FieldDef } from './post-schema';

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
