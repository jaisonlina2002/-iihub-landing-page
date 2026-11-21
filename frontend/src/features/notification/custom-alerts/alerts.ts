import type { Alert, AlertConditions, AlertList } from '../api/alerts';

/** Post types, with the words people see. Same codes as the server. */
export const POST_TYPE_OPTIONS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'ug_stem_project', label: 'UG STEM project' },
  { id: 'pg_project', label: 'PG project' },
  { id: 'thesis', label: 'Thesis' },
  { id: 'research_paper', label: 'Research paper' },
  { id: 'startup_idea', label: 'Startup idea' },
  { id: 'startup_venture', label: 'Startup venture' },
  { id: 'problem_statement', label: 'Problem statement' },
  { id: 'event', label: 'Event' },
  { id: 'internship_opening', label: 'Internship' },
  { id: 'job_opening', label: 'Job' },
  { id: 'freelance_gig', label: 'Freelance gig' },
  { id: 'mentor_opportunity', label: 'Mentor opportunity' },
  { id: 'hackathon', label: 'Hackathon' },
  { id: 'challenge_competition', label: 'Challenge or competition' },
  { id: 'funding_opportunity', label: 'Funding opportunity' },
  { id: 'lab_resource', label: 'Lab resource' },
];

export const ROLE_OPTIONS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'student', label: 'Student' },
  { id: 'researcher', label: 'Researcher' },
  { id: 'employee', label: 'Employee' },
  { id: 'mentor', label: 'Mentor' },
  { id: 'freelancer', label: 'Freelancer' },
];

/** States and union territories the server understands (lower-case, as it stores them). */
export const STATE_OPTIONS: readonly string[] = [
  'andhra pradesh', 'arunachal pradesh', 'assam', 'bihar', 'chhattisgarh', 'goa', 'gujarat', 'haryana', 'himachal pradesh',
  'jharkhand', 'karnataka', 'kerala', 'madhya pradesh', 'maharashtra', 'manipur', 'meghalaya', 'mizoram', 'nagaland', 'odisha',
  'punjab', 'rajasthan', 'sikkim', 'tamil nadu', 'telangana', 'tripura', 'uttar pradesh', 'uttarakhand', 'west bengal',
  'delhi', 'chandigarh', 'puducherry', 'jammu and kashmir', 'ladakh',
];

export const MAX_ITEMS = 10;

export const titleCase = (text: string) => text.replace(/(^|[\s-])([a-z])/g, (_m, edge: string, ch: string) => edge + ch.toUpperCase());

/** A place (school or organisation) picked in the builder. */
export interface PickedPlace {
  id: string;
  name: string;
}

/** What the builder form holds. */
export interface Draft {
  name: string;
  /** What the person wrote, kept with the alert. */
  text: string;
  postTypes: string[];
  placeCities: string[];
  placeStates: string[];
  following: boolean;
  keywordsAll: string[];
  keywords: string[];
  tags: string[];
  // About the author (optional, under "More options")
  schoolMe: boolean;
  schools: PickedPlace[];
  orgs: PickedPlace[];
  cityMe: boolean;
  cities: string[];
  roles: string[];
  skills: string[];
  /** Also send the matches in the daily email digest. Every match is in the notifications either way. */
  email: boolean;
}

export const emptyDraft = (): Draft => ({
  name: '',
  text: '',
  postTypes: [],
  placeCities: [],
  placeStates: [],
  following: false,
  keywordsAll: [],
  keywords: [],
  tags: [],
  schoolMe: false,
  schools: [],
  orgs: [],
  cityMe: false,
  cities: [],
  roles: [],
  skills: [],
  email: false,
});

/** The builder's answers as the server takes them: only what was chosen. */
export function toConditions(draft: Draft): AlertConditions {
  const out: AlertConditions = {};
  if (draft.postTypes.length) out.postTypes = draft.postTypes;
  if (draft.placeCities.length || draft.placeStates.length) {
    out.place = {
      ...(draft.placeCities.length ? { cities: draft.placeCities } : {}),
      ...(draft.placeStates.length ? { states: draft.placeStates } : {}),
    };
  }
  if (draft.following) out.following = true;
  if (draft.keywordsAll.length) out.keywordsAll = draft.keywordsAll;
  if (draft.keywords.length) out.keywords = draft.keywords;
  if (draft.tags.length) out.tags = draft.tags;
  if (draft.schoolMe || draft.schools.length) {
    out.school = { ...(draft.schoolMe ? { me: true } : {}), ...(draft.schools.length ? { ids: draft.schools.map((p) => p.id) } : {}) };
  }
  if (draft.orgs.length) out.org = { ids: draft.orgs.map((p) => p.id) };
  if (draft.cityMe || draft.cities.length) {
    out.city = { ...(draft.cityMe ? { me: true } : {}), ...(draft.cities.length ? { names: draft.cities } : {}) };
  }
  if (draft.roles.length) out.roles = draft.roles;
  if (draft.skills.length) out.skills = draft.skills;
  return out;
}

export const hasConditions = (c: AlertConditions) => Object.keys(c).length > 0;

/** Conditions (from the sentence reader, or a saved alert) back into the builder. "My school" stays a flag. */
export function draftFromConditions(
  c: AlertConditions,
  labels: AlertList['labels'] = { school: {}, org: {} },
  extra: Partial<Draft> = {},
): Draft {
  const mine = c.school?.me === true;
  const schoolIds = mine ? [] : (c.school?.ids ?? []);
  const cityNames = c.city?.me === true ? [] : (c.city?.names ?? []);
  return {
    ...emptyDraft(),
    postTypes: c.postTypes ?? [],
    placeCities: c.place?.cities ?? [],
    placeStates: c.place?.states ?? [],
    following: c.following === true,
    keywordsAll: c.keywordsAll ?? [],
    keywords: c.keywords ?? [],
    tags: c.tags ?? [],
    schoolMe: mine,
    schools: schoolIds.map((id) => ({ id, name: labels.school[id] ?? 'A school' })),
    orgs: (c.org?.ids ?? []).map((id) => ({ id, name: labels.org[id] ?? 'An organisation' })),
    cityMe: c.city?.me === true,
    cities: cityNames,
    roles: c.roles ?? [],
    skills: c.skills ?? [],
    ...extra,
  };
}

/** A saved alert back into the builder, to edit it. */
export function draftFromAlert(alert: Alert, labels: AlertList['labels']): Draft {
  return draftFromConditions(alert.conditions, labels, {
    name: alert.name,
    text: alert.originalQuery ?? '',
    email: alert.email,
  });
}

const list = (items: string[]) => (items.length <= 2 ? items.join(' or ') : `${items.slice(0, 2).join(', ')} or ${items.length - 2} more`);

/** An alert in one sentence: "New job posts in Trichy or Tamil Nadu, mentioning data and analyst". */
export function describeAlert(c: AlertConditions, labels: AlertList['labels']): string {
  const typeLabel = (id: string) => POST_TYPE_OPTIONS.find((t) => t.id === id)?.label.toLowerCase() ?? id;
  const roleLabel = (id: string) => ROLE_OPTIONS.find((r) => r.id === id)?.label.toLowerCase() ?? id;
  const what = c.postTypes?.length ? `${list(c.postTypes.map(typeLabel))} posts` : 'posts';

  const who: string[] = [];
  if (c.roles?.length) who.push(`${list(c.roles.map(roleLabel))}s`);
  const people: string[] = [];
  if (c.school?.me) people.push('studied at my school');
  const named = (c.school?.ids ?? []).map((id) => labels.school[id]).filter(Boolean);
  if (!c.school?.me && named.length) people.push(`studied at ${list(named)}`);
  const orgs = (c.org?.ids ?? []).map((id) => labels.org[id]).filter(Boolean);
  if (orgs.length) people.push(`work at ${list(orgs)}`);
  if (c.city?.me) people.push('live in my city');
  else if (c.city?.names?.length) people.push(`live in ${list(c.city.names.map(titleCase))}`);
  if (c.skills?.length) people.push(`know ${list(c.skills)}`);

  let sentence = `New ${what}`;
  if (c.following) sentence += ' by organisations I follow';
  const places = [...(c.place?.cities ?? []), ...(c.place?.states ?? [])].map(titleCase);
  if (places.length) sentence += ` in ${list(places)}`;
  if (who.length || people.length) sentence += ` by ${who.length ? who.join(' ') : 'people'}${people.length ? ` who ${people.join(' and ')}` : ''}`;
  const extras: string[] = [];
  if (c.tags?.length) extras.push(`tagged ${list(c.tags.map((t) => `#${t}`))}`);
  if (c.keywordsAll?.length) extras.push(`mentioning ${c.keywordsAll.length <= 3 ? c.keywordsAll.join(', ') : `${c.keywordsAll.slice(0, 3).join(', ')} and ${c.keywordsAll.length - 3} more`}`);
  if (c.keywords?.length) extras.push(`mentioning ${list(c.keywords)}`);
  if (extras.length) sentence += `, ${extras.join(' and ')}`;
  return sentence;
}

/** A name for an alert nobody named: the sentence, cut to the 60 characters the server allows. */
export function defaultName(c: AlertConditions, labels: AlertList['labels']): string {
  const text = describeAlert(c, labels);
  return text.length <= 60 ? text : `${text.slice(0, 57).trimEnd()}...`;
}
