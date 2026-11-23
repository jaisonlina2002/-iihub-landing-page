import { pageHref, pageInitials, parsePageList } from './pages';

describe('pages list (Institutes & Labs card)', () => {
  it('reads well-formed pages and skips the rest', () => {
    const pages = parsePageList({
      pages: [
        { kind: 'institution', slug: 'iisc', name: 'IISc Robotics Lab', type: 'university', city: 'Bengaluru', verified: true, logoUrl: null },
        { kind: 'organization', slug: 'acme', name: 'Acme', type: 'startup', city: '', verified: false, logoUrl: 'https://x/y.png' },
        { kind: 'other', slug: 'x', name: 'Bad kind' },
        { kind: 'institution', slug: '', name: 'No slug' },
        'junk',
      ],
    });
    expect(pages.map((p) => p.slug)).toEqual(['iisc', 'acme']);
    expect(pages[0]).toMatchObject({ verified: true, city: 'Bengaluru' });
    expect(pages[1]).toMatchObject({ city: null, logoUrl: 'https://x/y.png' });
  });

  it('answers an empty list for anything unexpected', () => {
    expect(parsePageList(null)).toEqual([]);
    expect(parsePageList({ pages: 'no' })).toEqual([]);
  });

  it('opens institutions and organisations at their own pages', () => {
    expect(pageHref({ kind: 'institution', slug: 'iisc' })).toBe('/institution/iisc');
    expect(pageHref({ kind: 'organization', slug: 'acme labs' })).toBe('/company/acme%20labs');
  });

  it('makes tile letters from the name', () => {
    expect(pageInitials('IIT Patna Agritech')).toBe('IP');
    expect(pageInitials('Acme')).toBe('AC');
    expect(pageInitials('   ')).toBe('·');
  });
});
