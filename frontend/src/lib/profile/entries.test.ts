import {
  emptyEducation,
  emptyExperience,
  endBeforeStart,
  formatMonthYear,
  isEducationBlank,
  isExperienceBlank,
  previewEducation,
  previewExperience,
  savableEducation,
  savableExperience,
  summariseEducation,
  summariseExperience,
  validateEducation,
  validateExperience,
  validateMonthYear,
  yearRange,
} from './entries';

const my = (month: string, year: string) => ({ month, year });

describe('formatMonthYear (MMM-YYYY)', () => {
  it('writes the month as three letters, a dash and the year', () => {
    expect(formatMonthYear(my('8', '2022'))).toBe('Aug-2022');
    expect(formatMonthYear(my('1', '1999'))).toBe('Jan-1999');
    expect(formatMonthYear(my('12', '2030'))).toBe('Dec-2030');
  });

  it('shows only the year when there is no month, and nothing when empty', () => {
    expect(formatMonthYear(my('', '2022'))).toBe('2022');
    expect(formatMonthYear(my('', ''))).toBe('');
    expect(formatMonthYear(my('8', ''))).toBe('');
  });

  it('ignores a month outside 1-12', () => {
    expect(formatMonthYear(my('13', '2022'))).toBe('2022');
    expect(formatMonthYear(my('0', '2022'))).toBe('2022');
  });
});

describe('validateMonthYear', () => {
  it('accepts empty, year-only and month plus year', () => {
    expect(validateMonthYear(my('', ''))).toBeNull();
    expect(validateMonthYear(my('', '2022'))).toBeNull();
    expect(validateMonthYear(my('5', '2022'))).toBeNull();
  });

  it('asks for the year when only a month is chosen', () => {
    expect(validateMonthYear(my('5', ''))).toMatch(/year/i);
  });

  it.each(['22', '20222', 'abcd', '20 22'])('rejects the year "%s"', (year) => {
    expect(validateMonthYear(my('', year))).toMatch(/4-digit/);
  });

  it('keeps the year within 1950-2100', () => {
    expect(validateMonthYear(my('', '1949'))).toMatch(/between/);
    expect(validateMonthYear(my('', '2101'))).toMatch(/between/);
    expect(validateMonthYear(my('', '1950'))).toBeNull();
    expect(validateMonthYear(my('', '2100'))).toBeNull();
  });
});

describe('endBeforeStart', () => {
  it('compares months within the same year', () => {
    expect(endBeforeStart(my('9', '2022'), my('3', '2022'))).toBe(true);
    expect(endBeforeStart(my('3', '2022'), my('9', '2022'))).toBe(false);
    expect(endBeforeStart(my('5', '2022'), my('5', '2022'))).toBe(false);
  });

  it('compares years', () => {
    expect(endBeforeStart(my('', '2022'), my('', '2021'))).toBe(true);
    expect(endBeforeStart(my('', '2021'), my('', '2022'))).toBe(false);
  });

  it('never calls a year-only range in one year backwards', () => {
    expect(endBeforeStart(my('', '2022'), my('', '2022'))).toBe(false);
    expect(endBeforeStart(my('12', '2022'), my('', '2022'))).toBe(false);
    expect(endBeforeStart(my('', '2022'), my('1', '2022'))).toBe(false);
  });

  it('is false when either side is missing', () => {
    expect(endBeforeStart(my('', ''), my('3', '2022'))).toBe(false);
    expect(endBeforeStart(my('3', '2022'), my('', ''))).toBe(false);
  });
});

describe('blank entries are ignored, touched ones are validated', () => {
  it('a fresh entry is blank and has no errors', () => {
    expect(isEducationBlank(emptyEducation())).toBe(true);
    expect(isExperienceBlank(emptyExperience())).toBe(true);
    expect(validateEducation(emptyEducation())).toEqual({});
    expect(validateExperience(emptyExperience())).toEqual({});
  });

  it('education needs an institution and a level once anything is filled', () => {
    const entry = { ...emptyEducation(), degree: 'B.Tech' };
    expect(validateEducation(entry)).toEqual({
      institution: 'Enter the institution name.',
      level: 'Select the education level.',
    });
    expect(
      validateEducation({ ...entry, institution: 'Anna University', level: 'Bachelor' }),
    ).toEqual({});
  });

  it('work needs a company and a title once anything is filled', () => {
    const entry = { ...emptyExperience(), start: my('6', '2022') };
    expect(Object.keys(validateExperience(entry)).sort()).toEqual(['jobTitle', 'organisation']);
  });

  it('flags an end before the start, but not when currently there', () => {
    const base = {
      ...emptyExperience(),
      organisation: 'Acme',
      jobTitle: 'Engineer',
      start: my('9', '2022'),
      end: my('3', '2022'),
    };
    expect(validateExperience(base).end).toMatch(/can't be before/);
    expect(validateExperience({ ...base, current: true })).toEqual({});
  });

  it('reports a bad date on the right field', () => {
    const entry = {
      ...emptyEducation(),
      institution: 'X',
      level: 'Master',
      start: my('', '20'),
      end: my('4', ''),
    };
    const errors = validateEducation(entry);
    expect(errors.start).toMatch(/4-digit/);
    expect(errors.end).toMatch(/year/i);
  });
});

describe('what is sent to the server', () => {
  it('keeps only entries with their required fields, in order', () => {
    const entries = [
      { ...emptyEducation(), institution: 'A', level: 'Bachelor' },
      emptyEducation(),
      { ...emptyEducation(), institution: 'B' },
      { ...emptyEducation(), institution: 'C', level: 'Master' },
    ];
    expect(savableEducation(entries).map((e) => e.institution)).toEqual(['A', 'C']);

    const work = [
      { ...emptyExperience(), organisation: 'Acme', jobTitle: 'Dev' },
      { ...emptyExperience(), organisation: 'NoTitle' },
    ];
    expect(savableExperience(work)).toHaveLength(1);
  });
});

describe('preview summaries are short and high level', () => {
  it('prefers the degree to the level, then the institution', () => {
    expect(
      summariseEducation({ ...emptyEducation(), degree: 'B.Tech', level: 'Bachelor', institution: 'Anna University' }),
    ).toBe('B.Tech · Anna University');
    expect(
      summariseEducation({ ...emptyEducation(), level: 'Master', institution: 'IISc' }),
    ).toBe('Master · IISc');
  });

  it('writes title then company', () => {
    expect(
      summariseExperience({ ...emptyExperience(), jobTitle: 'Robotics Engineer', organisation: 'Acme Labs' }),
    ).toBe('Robotics Engineer · Acme Labs');
  });

  it('clips a long line', () => {
    const line = summariseExperience({
      ...emptyExperience(),
      jobTitle: 'Senior Principal Staff Distinguished Engineer',
      organisation: 'A Very Long Company Name Private Limited',
    });
    expect(line.length).toBeLessThanOrEqual(48);
    expect(line.endsWith('…')).toBe(true);
  });
});

describe('the preview entries: title and years, with the place underneath', () => {
  it('writes an education entry as degree, years and institution', () => {
    expect(
      previewEducation({
        ...emptyEducation(),
        degree: 'B.Tech Electronics',
        level: 'Bachelor',
        institution: 'Anna University',
        start: my('8', '2018'),
        end: my('5', '2022'),
      }),
    ).toEqual({ title: 'B.Tech Electronics', years: '2018 – 2022', org: 'Anna University' });
  });

  it('uses the level when there is no degree text', () => {
    expect(previewEducation({ ...emptyEducation(), level: 'Master', institution: 'IISc' }).title).toBe('Master');
  });

  it('writes a work entry as job title, years and company', () => {
    expect(
      previewExperience({
        ...emptyExperience(),
        jobTitle: 'Robotics Engineer',
        organisation: 'Acme Labs',
        start: my('6', '2021'),
        current: true,
      }),
    ).toEqual({ title: 'Robotics Engineer', years: '2021 – Present', org: 'Acme Labs' });
  });

  it('keeps long titles and names short', () => {
    const entry = previewExperience({
      ...emptyExperience(),
      jobTitle: 'Senior Principal Staff Distinguished Engineer of Everything',
      organisation: 'A Very Long Company Name Private Limited Of The Southern Region',
    });
    expect(entry.title.length).toBeLessThanOrEqual(40);
    expect(entry.org.length).toBeLessThanOrEqual(48);
  });
});

describe('yearRange', () => {
  it('handles a range, one year, a current role and nothing', () => {
    expect(yearRange(my('', '2018'), my('', '2022'), false)).toBe('2018 – 2022');
    expect(yearRange(my('', '2020'), my('', '2020'), false)).toBe('2020');
    expect(yearRange(my('', '2020'), my('', ''), false)).toBe('2020');
    expect(yearRange(my('', '2021'), my('', ''), true)).toBe('2021 – Present');
    expect(yearRange(my('', ''), my('', ''), false)).toBe('');
  });
});
