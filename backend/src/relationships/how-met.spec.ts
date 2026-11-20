/// <reference types="jest" />

import { buildHowMet, educationEntry, howMetForReceiver, overlapYears, workEntry, type PlaceEntry } from './how-met';

const ZOHO = '11111111-1111-4111-8111-111111111111';
const PSG = '22222222-2222-4222-8222-222222222222';

const work = (placeId: string | null, name: string, start: number | null, end: number | null): PlaceEntry =>
  workEntry({ organizationId: placeId, institutionId: null, organisationName: name, startYear: start, endYear: end });
const college = (placeId: string | null, name: string, start: number | null, end: number | null): PlaceEntry =>
  educationEntry({ institutionId: placeId, institutionName: name, qualificationLevel: 'bachelor', startYear: start, endYear: end });

describe('How do you know them?', () => {
  const sender = [work(ZOHO, 'Zoho', 2021, 2023), college(PSG, 'PSG College of Technology', 2017, 2021), work(null, 'Freelance', 2016, 2017)];

  it('with a visible profile, puts the place both were at in the same years first and picks it', () => {
    const receiver = [work(ZOHO, 'Zoho Corporation', 2022, null), college(null, 'Anna University', 2015, 2019)];
    const ctx = buildHowMet(sender, receiver);
    expect(ctx.mode).toBe('matched');
    expect(ctx.options[0]).toMatchObject({ kind: 'work', placeName: 'Zoho', shared: true, together: '2022–2023' });
    expect(ctx.recommended).toBe(ctx.options[0]!.key);
    expect(ctx.options.slice(-2).map((o) => o.kind)).toEqual(['i2hub', 'other']);
  });

  it('with a private profile, offers only the sender’s own places and marks nothing as shared', () => {
    const ctx = buildHowMet(sender, null);
    expect(ctx.mode).toBe('self');
    expect(ctx.recommended).toBeNull();
    expect(ctx.options.every((o) => !o.shared && o.together === null)).toBe(true);
    expect(ctx.options.map((o) => o.placeName).filter(Boolean)).toEqual(['Zoho', 'PSG College of Technology', 'Freelance']);
  });

  it('matches typed-in places by name, and does not mix work with college', () => {
    const receiver = [work(null, ' freelance ', 2016, 2016), work(PSG, 'PSG (staff)', 2017, 2018)];
    const ctx = buildHowMet(sender, receiver);
    expect(ctx.options.find((o) => o.placeName === 'Freelance')).toMatchObject({ shared: true, together: '2016' });
    expect(ctx.options.find((o) => o.placeName === 'PSG College of Technology')).toMatchObject({ shared: false });
  });

  it('works out overlapping years, with an open end as this year', () => {
    expect(overlapYears(work(null, 'a', 2020, null), work(null, 'a', 2018, 2021), 2026)).toBe('2020–2021');
    expect(overlapYears(work(null, 'a', 2010, 2012), work(null, 'a', 2015, 2016), 2026)).toBeNull();
    expect(overlapYears(work(null, 'a', null, 2012), work(null, 'a', 2010, 2016), 2026)).toBeNull();
  });

  it('tells the receiver whether the claimed place is on their own profile', () => {
    const mine = [work(ZOHO, 'Zoho', 2020, null)];
    const claim = (placeId: string | null, name: string) => ({ howMetKind: 'work', howMetPlaceId: placeId, howMetPlaceName: name, howMetOther: null });
    expect(howMetForReceiver(claim(ZOHO, 'Zoho'), mine)).toMatchObject({ placeName: 'Zoho', check: 'match' });
    expect(howMetForReceiver(claim(PSG, 'PSG'), mine)).toMatchObject({ check: 'none' });
    expect(howMetForReceiver({ howMetKind: 'other', howMetPlaceId: null, howMetPlaceName: null, howMetOther: 'Hackathon' }, mine)).toMatchObject({
      kind: 'other',
      other: 'Hackathon',
      check: null,
    });
    expect(howMetForReceiver({ howMetKind: null, howMetPlaceId: null, howMetPlaceName: null, howMetOther: null }, mine)).toBeNull();
  });
});
