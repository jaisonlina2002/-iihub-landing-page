/**
 * Structured people stored as a JSON list in post details.
 *
 * Saved as a JSON list in the details string:
 *   platform member  { "userId": "<uuid>", "name": "...", "username": "..." }
 *   anyone else      { "name": "...", "organisation"?: "...", "role"?: "...", "email"?: "..." }
 * A platform member always carries their real account id; anyone else is a
 * plain record, never a user account, and is never linked to an account by
 * name or email. Older posts hold a plain "Name (Role), Name" line, which is
 * read as names and left as it is.
 *
 * The public feed gets {@link publicPeople}: names, roles and usernames
 * only. Emails and account ids never leave the server.
 */

export const PEOPLE_MAX = 20;
export const PERSON_KEYS = [
  'teamMembers',
  'mentor',
  'guide',
  'supervisor',
  'coauthors',
  'founders',
  'collaborators',
  'members',
] as const;
export const SINGLE_PERSON_KEYS = ['mentor', 'guide', 'supervisor'] as const;
const NAME_MAX = 120;
const ORG_MAX = 120;
const ROLE_MAX = 80;
const EMAIL_MAX = 254;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}$/i;

export interface PersonRecord {
  userId?: string;
  name: string;
  username?: string;
  organisation?: string;
  role?: string;
  email?: string;
}

/** Thrown with a message the author can act on. */
export class PersonFieldsError extends Error {}

/** Trims, drops control characters and caps the length; '' when nothing is left. */
function clean(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  // Control characters are exactly what this strips.
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

/** The stored list, or null for an older plain-text line (or nothing). */
export function parsePeople(raw: unknown): PersonRecord[] | null {
  if (typeof raw !== 'string' || !raw.trim().startsWith('[')) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PersonRecord[]) : null;
  } catch {
    return null;
  }
}

/**
 * Checks and cleans a submitted list (before the account lookup): the shape,
 * lengths, email format, the size of the team, and duplicates (the same
 * account twice, or the same outside person twice). Throws PersonFieldsError.
 */
export function sanitisePeople(raw: unknown, maxMembers = PEOPLE_MAX): PersonRecord[] {
  let list: unknown;
  try {
    list = JSON.parse(String(raw));
  } catch {
    throw new PersonFieldsError('People could not be read. Remove and add them again.');
  }
  if (!Array.isArray(list)) throw new PersonFieldsError('People could not be read. Remove and add them again.');
  if (list.length > maxMembers) {
    throw new PersonFieldsError(maxMembers === 1 ? 'A person field can list at most one person.' : `A list can include at most ${maxMembers} people.`);
  }

  const out: PersonRecord[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    if (!item || typeof item !== 'object') throw new PersonFieldsError('People could not be read. Remove and add them again.');
    const entry = item as Record<string, unknown>;
    const name = clean(entry.name, NAME_MAX);
    const userId = typeof entry.userId === 'string' ? entry.userId.trim().toLowerCase() : '';
    if (userId) {
      if (!UUID.test(userId)) throw new PersonFieldsError('A person account was not found.');
      if (seen.has(`u:${userId.toLowerCase()}`)) continue;
      seen.add(`u:${userId.toLowerCase()}`);
      out.push({ userId, name });
      continue;
    }
    if (!name) throw new PersonFieldsError('Each person needs a name.');
    const email = clean(entry.email, EMAIL_MAX).toLowerCase();
    if (email && !EMAIL.test(email)) throw new PersonFieldsError(`Enter a valid email for ${name}.`);
    const key = email ? `e:${email}` : `n:${name.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const record: PersonRecord = { name };
    const organisation = clean(entry.organisation, ORG_MAX);
    const role = clean(entry.role, ROLE_MAX);
    if (organisation) record.organisation = organisation;
    if (role) record.role = role;
    if (email) record.email = email;
    out.push(record);
  }
  return out;
}

/** What everyone may see: name, role, organisation and (platform members) the username. */
export function publicPeople(raw: string, maxMembers = PEOPLE_MAX): string {
  const list = parsePeople(raw);
  if (!list) return ''; // unreadable JSON shows nothing rather than leaking its raw text
  const shown = list
    .filter((member) => member && typeof member.name === 'string' && member.name.trim())
    .slice(0, maxMembers)
    .map((member) => {
      const out: Record<string, string> = { name: clean(member.name, NAME_MAX) };
      if (member.userId && member.username) out.username = clean(member.username, 60);
      const role = clean(member.role, ROLE_MAX);
      const organisation = clean(member.organisation, ORG_MAX);
      if (role) out.role = role;
      if (organisation) out.organisation = organisation;
      return out;
    });
  return JSON.stringify(shown);
}
