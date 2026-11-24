import { MIN_AGE, dateOfBirthProblem, latestDateOfBirth } from './age';

const NOW = new Date('2026-11-07T12:00:00Z');

describe('date of birth rules', () => {
  it('knows the minimum age', () => {
    expect(MIN_AGE).toBe(13);
    expect(latestDateOfBirth(NOW)).toBe('2013-11-07');
  });

  it('accepts someone exactly 13 and older', () => {
    expect(dateOfBirthProblem('2013-11-07', NOW)).toBeNull();
    expect(dateOfBirthProblem('1998-03-04', NOW)).toBeNull();
  });

  it('refuses empty, future, and under 13', () => {
    expect(dateOfBirthProblem('', NOW)).toBe('Enter your date of birth.');
    expect(dateOfBirthProblem('2999-01-01', NOW)).toMatch(/future/);
    expect(dateOfBirthProblem('2013-11-08', NOW)).toMatch(/at least 13/);
    expect(dateOfBirthProblem('2020-01-01', NOW)).toMatch(/at least 13/);
  });
});
