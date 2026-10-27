import { addDraft, loadDrafts, parseTags, removeDraft } from './drafts';

describe('post drafts', () => {
  beforeEach(() => window.localStorage.clear());

  it('saves newest first and removes by id', () => {
    expect(addDraft({ type: 'Hackathon', title: 'First', body: 'x'.repeat(12), tags: [] })).toBe(true);
    addDraft({ type: 'Grant', title: 'Second', body: 'y'.repeat(12), tags: ['ai'] });

    const drafts = loadDrafts();
    expect(drafts.map((d) => d.title)).toEqual(['Second', 'First']);

    removeDraft(drafts[0].id);
    expect(loadDrafts().map((d) => d.title)).toEqual(['First']);
  });

  it('ignores corrupt storage instead of throwing', () => {
    window.localStorage.setItem('iihub.postDrafts.v1', '{not json');
    expect(loadDrafts()).toEqual([]);
    window.localStorage.setItem('iihub.postDrafts.v1', '{"a":1}');
    expect(loadDrafts()).toEqual([]);
  });

  it('parses tags: trimmed, lower case, unique, at most 8', () => {
    expect(parseTags('Dev, ML ,dev,')).toEqual(['dev', 'ml']);
    expect(parseTags('a,b,c,d,e,f,g,h,i,j')).toHaveLength(8);
  });
});
