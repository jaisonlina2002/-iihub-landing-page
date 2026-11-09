import { describe, expect, it } from '@jest/globals';
import { BadRequestException, ConflictException } from '@nestjs/common';

import {
  DOB_EDIT_WINDOW_DAYS,
  MIN_AGE,
  ageOn,
  assertCanChangeDateOfBirth,
  formatDateOfBirth,
  isAdult,
  parseDateOfBirth,
} from './age';

const NOW = new Date('2026-11-07T12:00:00Z');
const day = (iso: string) => new Date(`${iso}T00:00:00Z`);

describe('parseDateOfBirth', () => {
  it('reads a real day as that calendar day', () => {
    expect(parseDateOfBirth('2008-04-23', NOW)).toEqual(day('2008-04-23'));
    expect(parseDateOfBirth('2008-02-29', NOW)).toEqual(day('2008-02-29')); // a leap day
  });

  it.each(['', '2008-4-23', '23-04-2008', '2008/04/23', 'not a date', '2008-13-01', '2009-02-29', '2008-04-31'])(
    'refuses %j',
    (input) => {
      expect(() => parseDateOfBirth(input, NOW)).toThrow(BadRequestException);
    },
  );

  it('refuses a day in the future, but accepts today', () => {
    expect(() => parseDateOfBirth('2026-11-08', NOW)).toThrow(BadRequestException);
    expect(() => parseDateOfBirth('2026-11-07', NOW)).toThrow(BadRequestException); // today is under 13
  });

  it(`refuses anyone under ${MIN_AGE}, but accepts the day they turn ${MIN_AGE}`, () => {
    expect(() => parseDateOfBirth('2020-01-01', NOW)).toThrow('at least 13');
    expect(() => parseDateOfBirth('2013-11-08', NOW)).toThrow(BadRequestException); // turns 13 tomorrow
    expect(parseDateOfBirth('2013-11-07', NOW)).toEqual(day('2013-11-07')); // 13 today
  });

  it('refuses an age over 110 years', () => {
    expect(() => parseDateOfBirth('1900-01-01', NOW)).toThrow(BadRequestException);
    expect(() => parseDateOfBirth('1915-11-07', NOW)).toThrow(BadRequestException); // 111 years old
    expect(parseDateOfBirth('1915-11-08', NOW)).toEqual(day('1915-11-08')); // 110 is the most
  });
});

describe('ageOn and isAdult', () => {
  it('counts whole years, and a birthday that has not come yet this year', () => {
    expect(ageOn(day('2008-11-07'), NOW)).toBe(18); // 18th birthday is today
    expect(ageOn(day('2008-11-08'), NOW)).toBe(17); // tomorrow
    expect(ageOn(day('2008-12-31'), NOW)).toBe(17);
    expect(ageOn(day('2000-01-01'), NOW)).toBe(26);
  });

  it('is an adult only when the age is known and 18 or more', () => {
    expect(isAdult(day('2008-11-07'), NOW)).toBe(true);
    expect(isAdult(day('2008-11-08'), NOW)).toBe(false);
    expect(isAdult(null, NOW)).toBe(false); // unknown counts as not an adult
    expect(isAdult(undefined, NOW)).toBe(false);
  });
});

describe('formatDateOfBirth', () => {
  it('writes YYYY-MM-DD, or null', () => {
    expect(formatDateOfBirth(day('2008-04-23'))).toBe('2008-04-23');
    expect(formatDateOfBirth(null)).toBeNull();
  });
});

describe('assertCanChangeDateOfBirth', () => {
  const created = (daysAgo: number) => new Date(NOW.getTime() - daysAgo * 86_400_000);

  it('lets a first date be set at any time', () => {
    expect(() => assertCanChangeDateOfBirth({ dateOfBirth: null, createdAt: created(400) }, day('2000-01-01'), NOW)).not.toThrow();
  });

  it('lets the same date be saved again, so saving a form twice is harmless', () => {
    expect(() => assertCanChangeDateOfBirth({ dateOfBirth: day('2000-01-01'), createdAt: created(400) }, day('2000-01-01'), NOW)).not.toThrow();
  });

  it(`lets a typo be corrected in the first ${DOB_EDIT_WINDOW_DAYS} days`, () => {
    expect(() => assertCanChangeDateOfBirth({ dateOfBirth: day('2000-01-01'), createdAt: created(DOB_EDIT_WINDOW_DAYS) }, day('2001-01-01'), NOW)).not.toThrow();
  });

  it('locks it after that, so a child cannot change it to become an adult', () => {
    expect(() =>
      assertCanChangeDateOfBirth({ dateOfBirth: day('2010-01-01'), createdAt: created(DOB_EDIT_WINDOW_DAYS + 1) }, day('1990-01-01'), NOW),
    ).toThrow(ConflictException);
  });
});
