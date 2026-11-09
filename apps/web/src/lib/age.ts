/** The youngest age that may use I2HUB (the server enforces it too). */
export const MIN_AGE = 13;

/** The latest date of birth that is allowed today, as "YYYY-MM-DD" (13 years ago). */
export function latestDateOfBirth(now: Date = new Date()): string {
  const d = new Date(Date.UTC(now.getUTCFullYear() - MIN_AGE, now.getUTCMonth(), now.getUTCDate()));
  return d.toISOString().slice(0, 10);
}

/** What to tell someone whose date of birth is empty, in the future, or under the minimum. */
export function dateOfBirthProblem(value: string, now: Date = new Date()): string | null {
  if (!value) return 'Enter your date of birth.';
  if (value > now.toISOString().slice(0, 10)) return 'Your date of birth cannot be in the future.';
  if (value > latestDateOfBirth(now)) return `You must be at least ${MIN_AGE} years old to use I2HUB.`;
  return null;
}
