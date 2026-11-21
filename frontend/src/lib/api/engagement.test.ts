import { parseProfileMetrics, parseStats } from './engagement';

describe('profile card numbers', () => {
  it('reads the totals', () => {
    expect(parseProfileMetrics({ posts: 4, likes: 12, reshares: 3, connections: 7 })).toEqual({
      posts: 4,
      likes: 12,
      reshares: 3,
      connections: 7,
    });
  });

  it('answers null for anything that is not all the counts, never invented zeros', () => {
    expect(parseProfileMetrics(null)).toBeNull();
    expect(parseProfileMetrics({ posts: 1, likes: 'x', reshares: 0, connections: 0 })).toBeNull();
    expect(parseProfileMetrics({ posts: -1, likes: 0, reshares: 0, connections: 0 })).toBeNull();
    expect(parseProfileMetrics({ posts: 1 })).toBeNull();
  });
});

describe('post counts', () => {
  it('reads a post\'s counts and what this reader did, defaulting to nothing', () => {
    expect(parseStats({ likes: 2, comments: 1, reshares: 0, liked: true, reshared: false })).toEqual({
      likes: 2, comments: 1, reshares: 0, liked: true, reshared: false,
    });
    expect(parseStats(undefined)).toEqual({ likes: 0, comments: 0, reshares: 0, liked: false, reshared: false });
  });
});
