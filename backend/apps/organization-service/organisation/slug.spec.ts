import { slugify, uniqueSlug } from './slug';

describe('slugify', () => {
  it('makes a readable link from a legal name', () => {
    expect(slugify('Acme Labs Pvt. Ltd.')).toBe('acme-labs-pvt-ltd');
    expect(slugify('  PSG College of Technology  ')).toBe('psg-college-of-technology');
  });

  it('drops accents and symbols', () => {
    expect(slugify('Café Ünïversity & Co.')).toBe('cafe-university-co');
  });

  it('falls back to "page" when nothing usable is left', () => {
    expect(slugify('!!!')).toBe('page');
    expect(slugify('')).toBe('page');
  });

  it('keeps it short and never ends on a hyphen', () => {
    const slug = slugify(`${'word '.repeat(30)}end`);
    expect(slug.length).toBeLessThanOrEqual(60);
    expect(slug.endsWith('-')).toBe(false);
  });
});

describe('uniqueSlug', () => {
  it('uses the plain slug when it is free', async () => {
    expect(await uniqueSlug('Acme Labs', async () => false)).toBe('acme-labs');
  });

  it('adds a number when the name is taken', async () => {
    const taken = new Set(['acme-labs', 'acme-labs-2']);
    expect(await uniqueSlug('Acme Labs', async (s) => taken.has(s))).toBe('acme-labs-3');
  });

  it('falls back to random characters when every number is taken', async () => {
    const slug = await uniqueSlug('Acme Labs', async (s) => /^acme-labs(-\d+)?$/.test(s));
    expect(slug).toMatch(/^acme-labs-[0-9a-f]{6}$/);
  });
});
