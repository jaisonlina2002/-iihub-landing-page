import { parseTags } from './drafts';

describe('post draft helpers', () => {
  it('parses tags: trimmed, lower case, unique, at most 8', () => {
    expect(parseTags('Dev, ML ,dev,')).toEqual(['dev', 'ml']);
    expect(parseTags('a,b,c,d,e,f,g,h,i,j')).toHaveLength(8);
  });
});
