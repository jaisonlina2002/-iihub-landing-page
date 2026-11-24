/// <reference types="jest" />

import { likePattern } from '../../search-service/search/search.service';
import { profileView, type ProfileOwner, type ProfileViewer } from './profile-access';

const owner = (over: Partial<ProfileOwner> = {}): ProfileOwner => ({
  visibility: 'public',
  visibilityAudience: [],
  visibilityPeople: [],
  ...over,
});
const viewer = (over: Partial<ProfileViewer> = {}): ProfileViewer => ({
  username: 'viewer',
  sharesCollege: false,
  sharesSchool: false,
  sharesWork: false,
  connected: false,
  ...over,
});

describe('profileView', () => {
  it('shows a public adult profile to anyone signed in', () => {
    expect(profileView(owner(), viewer())).toBe('full');
  });

  it('shows only the card of a private profile, and the whole profile once connected', () => {
    expect(profileView(owner({ visibility: 'private' }), viewer())).toBe('card');
    expect(profileView(owner({ visibility: 'private' }), viewer({ connected: true }))).toBe('full');
  });

  it('shows a custom profile to connections too', () => {
    expect(profileView(owner({ visibility: 'custom' }), viewer())).toBe('card');
    expect(profileView(owner({ visibility: 'custom' }), viewer({ connected: true }))).toBe('full');
  });

  it('shows a custom profile to a named person or to a named group, and to nobody else', () => {
    const custom = owner({ visibility: 'custom', visibilityPeople: ['viewer'], visibilityAudience: ['work'] });
    expect(profileView(custom, viewer())).toBe('full');
    expect(profileView({ ...custom, visibilityPeople: [] }, viewer({ sharesWork: true }))).toBe('full');
    expect(profileView({ ...custom, visibilityPeople: [] }, viewer({ sharesCollege: true }))).toBe('card');
    expect(profileView({ ...custom, visibilityAudience: ['college'], visibilityPeople: [] }, viewer({ sharesCollege: true }))).toBe('full');
  });
});

describe('likePattern', () => {
  it('lower-cases, trims, and escapes the characters LIKE treats as wild', () => {
    expect(likePattern('  Asha_K% ').like).toBe('%asha\\_k\\%%');
    expect(likePattern('Asha').prefix).toBe('asha%');
  });

  it('refuses a search that is too short or too long', () => {
    expect(() => likePattern('a')).toThrow(/at least 2/);
    expect(() => likePattern('x'.repeat(81))).toThrow(/limited to 80/);
  });
});
