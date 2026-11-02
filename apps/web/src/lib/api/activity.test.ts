import { parseActivity, relativeTime } from './activity';

describe('activity client', () => {
  it('keeps well-formed items and drops anything else', () => {
    const items = parseActivity({
      items: [
        { kind: 'published', postId: 'p1', title: 'Rover', postType: 'thesis', at: '2026-11-02T08:00:00Z' },
        { kind: 'liked', postId: 'p2', title: null, postType: 'hackathon', at: '2026-11-02T07:00:00Z' },
        { kind: 'deleted', postId: 'p3', postType: 'x', at: '2026-11-02T07:00:00Z' },
        { kind: 'liked', postId: 'p4', postType: 'x', at: 'not a date' },
        null,
        'text',
      ],
    });
    expect(items.map((i) => i.postId)).toEqual(['p1', 'p2']);
    expect(items[1].title).toBeNull();
    expect(parseActivity(null)).toEqual([]);
    expect(parseActivity({ items: 'x' })).toEqual([]);
  });

  it('reads the description and the text fields of a published post, and drops anything that is not text', () => {
    const [item] = parseActivity({
      items: [
        {
          kind: 'published', postId: 'p1', title: 'Rover', postType: 'thesis', at: '2026-11-02T08:00:00Z',
          excerpt: 'A rover.', details: { domain: 'Agriculture', count: 3, nested: { a: 1 } },
        },
      ],
    });
    expect(item.excerpt).toBe('A rover.');
    expect(item.details).toEqual({ domain: 'Agriculture' });
    // Rows without them carry neither key.
    const [plain] = parseActivity({ items: [{ kind: 'liked', postId: 'p2', postType: 'x', at: '2026-11-02T08:00:00Z' }] });
    expect('excerpt' in plain).toBe(false);
    expect('details' in plain).toBe(false);
  });

  it('says how long ago, then falls back to the date', () => {
    const now = new Date('2026-11-02T12:00:00Z');
    expect(relativeTime('2026-11-02T11:59:40Z', now)).toBe('just now');
    expect(relativeTime('2026-11-02T11:55:00Z', now)).toBe('5 min ago');
    expect(relativeTime('2026-11-02T09:00:00Z', now)).toBe('3 h ago');
    expect(relativeTime('2026-10-31T12:00:00Z', now)).toBe('2 d ago');
    expect(relativeTime('2026-09-01T12:00:00Z', now)).toMatch(/2026/);
  });
});
