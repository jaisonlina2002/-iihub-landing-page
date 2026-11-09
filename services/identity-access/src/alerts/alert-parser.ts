import { BadRequestException } from '@nestjs/common';

import { POST_TYPES } from '../posts/post-types.constants';
import { type AlertConditions, MAX_ITEMS } from './alert-conditions';
import { knownCity, stateOf } from './places';

export const MAX_QUERY_CHARS = 300;

/** One thing the parser understood, in words, for the preview. */
export interface Understood {
  kind: 'category' | 'place' | 'radius' | 'following' | 'tag' | 'words_all' | 'words_any' | 'skills';
  label: string;
  values: string[];
}

/** One thing the parser could not use, and why. */
export interface Ignored {
  text: string;
  reason: string;
  /** "info": harmless (it changes nothing). "unsupported": the person asked for something we cannot do yet. */
  level: 'info' | 'unsupported';
}

export interface ParsedAlert {
  conditions: AlertConditions;
  understood: Understood[];
  ignored: Ignored[];
  /** A short name made from the sentence. */
  suggestedName: string;
}

/** Phrases (longest first) that name a kind of post. */
const TYPE_PHRASES: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['problem statements', ['problem_statement']],
  ['problem statement', ['problem_statement']],
  ['research papers', ['research_paper']],
  ['research paper', ['research_paper']],
  ['startup ideas', ['startup_idea']],
  ['startup idea', ['startup_idea']],
  ['lab resources', ['lab_resource']],
  ['lab resource', ['lab_resource']],
  ['internships', ['internship_opening']],
  ['internship', ['internship_opening']],
  ['interns', ['internship_opening']],
  ['intern', ['internship_opening']],
  ['jobs', ['job_opening']],
  ['job', ['job_opening']],
  ['hiring', ['job_opening']],
  ['vacancies', ['job_opening']],
  ['vacancy', ['job_opening']],
  ['recruitment', ['job_opening']],
  ['freelance', ['freelance_gig']],
  ['freelancers', ['freelance_gig']],
  ['gigs', ['freelance_gig']],
  ['gig', ['freelance_gig']],
  ['hackathons', ['hackathon']],
  ['hackathon', ['hackathon']],
  ['competitions', ['challenge_competition']],
  ['competition', ['challenge_competition']],
  ['challenges', ['challenge_competition']],
  ['challenge', ['challenge_competition']],
  ['contests', ['challenge_competition']],
  ['funding', ['funding_opportunity']],
  ['grants', ['funding_opportunity']],
  ['grant', ['funding_opportunity']],
  ['scholarships', ['funding_opportunity']],
  ['scholarship', ['funding_opportunity']],
  ['fellowships', ['funding_opportunity']],
  ['mentorship', ['mentor_opportunity']],
  ['mentors', ['mentor_opportunity']],
  ['mentor', ['mentor_opportunity']],
  ['startups', ['startup_venture']],
  ['startup', ['startup_venture']],
  ['ventures', ['startup_venture']],
  ['theses', ['thesis']],
  ['thesis', ['thesis']],
  ['projects', ['ug_stem_project', 'pg_project']],
  ['project', ['ug_stem_project', 'pg_project']],
];

/** Words that carry no meaning for matching. */
const STOP = new Set(
  (
    'a an the me my i we you of for to about on at in by from with without and or but not any some all ' +
    'show notify tell alert alerts get give want need needs needed looking find send let know ' +
    'post posts posted publish published publishes new newly latest recent recently update updates ' +
    'around near nearby within inside across around ' +
    'opportunity opportunities opening openings position positions role roles related regarding ' +
    'requiring require required requires requirement requirements who that which where are is be been being ' +
    'please when whenever anything everything things thing every each ' +
    'last past next hour hours day days week weeks month months today yesterday tomorrow ago ' +
    'km kms kilometre kilometres kilometer kilometers mile miles organisation organisations organization organizations ' +
    'follow follows followed following happening happen happens held upcoming'
  ).split(' '),
);

const WORD = /^[\p{L}\p{N}]{3,30}$/u;

/** Words that name a skill or a tool. They are shown as "Skills" in the preview; the post is matched on the word. */
const SKILLS = new Set(
  (
    'python sql java javascript typescript react angular vue node nodejs excel tableau powerbi pandas numpy spark hadoop aws azure gcp ' +
    'docker kubernetes linux git matlab cad solidworks autocad arduino embedded iot vlsi verilog tensorflow pytorch django flask spring ' +
    'php ruby golang rust swift kotlin android ios flutter figma photoshop seo nlp mongodb postgres mysql oracle sap salesforce ' +
    'cybersecurity blockchain robotics'
  ).split(' '),
);

const label = (id: string) => POST_TYPES.find((t) => t.id === id)?.label ?? id;
const titleCase = (text: string) => text.replace(/\b\p{L}/gu, (c) => c.toUpperCase());

/**
 * Reads a sentence into alert conditions. It uses plain rules (word lists, the
 * places table and a few patterns), runs once when an alert is created, and never
 * touches the database, so it is cheap and predictable. Anything it cannot use is
 * returned in `ignored`, with a reason, so the person always knows what was left out.
 * The result is only a proposal: the person reviews and edits it, and the usual
 * parseConditions() check runs again when it is saved.
 */
export function parseAlertText(raw: string): ParsedAlert {
  const text = (raw ?? '').replace(/\s+/g, ' ').trim();
  if (!text) throw new BadRequestException('Write what you want to hear about.');
  if (text.length > MAX_QUERY_CHARS) throw new BadRequestException(`Keep it under ${MAX_QUERY_CHARS} characters.`);

  const conditions: AlertConditions = {};
  const understood: Understood[] = [];
  const ignored: Ignored[] = [];
  let rest = ` ${text.toLowerCase().replace(/[“”"']/g, '').replace(/[.!?;:()]/g, ' ').replace(/\bpower\s*bi\b/g, 'powerbi')} `;
  const take = (pattern: RegExp): string[] => {
    const found: string[] = [];
    rest = rest.replace(pattern, (m) => {
      found.push(m.trim());
      return ' ';
    });
    return found;
  };

  // --- radius: "within 50 km of Trichy" ---
  {
    const m = /\b(?:within|around|inside|upto|up to|in a)?\s*(\d+(?:\.\d+)?)\s*(km|kms|kilometres|kilometers|miles?)\b(?:\s+(?:of|from|around|radius))?\s*(?:of\s+)?(.*?)(?=\s+(?:jobs?|hackathons?|projects?|internships?|vacancies|events?)\b|$)/.exec(rest);
    if (m) {
      const km = m[2]!.startsWith('mile') ? Number(m[1]) * 1.60934 : Number(m[1]);
      const cityText = (m[3] ?? '').trim();
      const city = cityText ? (knownCity(cityText)?.city ?? null) : null;
      if (city && km > 0) {
        conditions.near = { city, withinKm: Math.round(km * 10) / 10 };
        understood.push({ kind: 'radius', label: 'Within', values: [`${conditions.near.withinKm} km of ${city}`] });
        rest = rest.replace(m[0], ' ');
      }
    }
  }

  // --- things we cannot do (said clearly, and removed so they do not become keywords) ---
  for (const m of take(/\b(?:within|around|inside|upto|up to|in a)?\s*\d+(?:\.\d+)?\s*(?:km|kms|kilometres|kilometers|miles?)\b(?:\s+(?:of|from|around|radius))?/g)) {
    ignored.push({
      text: m,
      level: 'unsupported',
      reason: 'We could not read the city for that distance. Say "within 50 km of Trichy".',
    });
  }
  for (const m of take(/\b(?:near me|nearby|close to me|around me|my location|my city|my area)\b/g)) {
    ignored.push({
      text: m,
      level: 'unsupported',
      reason: 'We cannot use "near me" yet. Name the city or state you mean.',
    });
  }
  for (const m of take(/\b(?:deadline|due|closing|closes|before|after|until|by)\s+(?:the\s+)?(?:\d{1,2}(?:st|nd|rd|th)?\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+\d{1,4})?\b|\b(?:upcoming|happening|starting|starts)\s+(?:next|this)\s+[a-z]+/g)) {
    ignored.push({ text: m, level: 'unsupported', reason: 'Conditions on dates and deadlines are not available yet.' });
  }
  for (const m of take(/\b(?:published|posted|from|in|within)?\s*(?:the\s+)?(?:last|past|previous)\s+\d+\s*(?:hours?|days?|weeks?|months?)\b|\b(?:today|this week|this month|recently|latest)\b/g)) {
    ignored.push({
      text: m,
      level: 'info',
      reason: 'Alerts only look at posts published after you save them, so a time window is not needed.',
    });
  }

  // --- organisations I follow ---
  if (take(/\b(?:(?:organisations?|organizations?|companies|company|pages?)\s+)?(?:that\s+)?(?:i|we)\s+follow(?:ed)?\b|\bfollowed\s+(?:organisations?|organizations?|companies)\b|\b(?:organisations?|organizations?)\s+i\s+follow\b/g).length) {
    conditions.following = true;
    understood.push({ kind: 'following', label: 'From', values: ['Organisations I follow'] });
  }

  // --- hashtags ---
  const tags = [...rest.matchAll(/#([\p{L}\p{N}_]{2,30})/gu)].map((m) => m[1]!);
  rest = rest.replace(/#[\p{L}\p{N}_]+/gu, ' ');
  if (tags.length) {
    conditions.tags = [...new Set(tags)].slice(0, MAX_ITEMS);
    understood.push({ kind: 'tag', label: 'Tags', values: conditions.tags.map((t) => `#${t}`) });
  }

  // --- what kind of post ---
  const types = new Set<string>();
  const phrasesUsed: string[] = [];
  for (const [phrase, ids] of TYPE_PHRASES) {
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${phrase.replace(/ /g, '\\s+')}(?![\\p{L}\\p{N}])`, 'u');
    if (pattern.test(rest)) {
      ids.forEach((id) => types.add(id));
      phrasesUsed.push(phrase);
      rest = rest.replace(new RegExp(pattern.source, 'gu'), ' ');
    }
  }
  if (/(?<![\p{L}\p{N}])events?(?![\p{L}\p{N}])/u.test(rest)) {
    rest = rest.replace(/(?<![\p{L}\p{N}])events?(?![\p{L}\p{N}])/gu, ' ');
    types.add('hackathon');
    types.add('challenge_competition');
    ignored.push({
      text: 'events',
      level: 'info',
      reason: 'I2HUB has no separate "Event" category, so we match hackathons and competitions. Change the categories below if you meant something else.',
    });
  }
  if (types.size) {
    conditions.postTypes = [...types].slice(0, MAX_ITEMS);
    understood.push({ kind: 'category', label: 'Category', values: conditions.postTypes.map(label) });
  }

  // --- where ---
  const cities = new Set<string>();
  const states = new Set<string>();
  const words = rest.split(/[\s,/&-]+/).filter(Boolean);
  const consumed = new Set<number>();
  for (let size = 3; size >= 1; size -= 1) {
    for (let i = 0; i + size <= words.length; i += 1) {
      if ([...Array(size).keys()].some((k) => consumed.has(i + k))) continue;
      const phrase = words.slice(i, i + size).join(' ');
      const state = stateOf(phrase);
      const city = knownCity(phrase);
      // A two-letter code such as "up" or "mp" is only a state when it is clearly one (it is also a common word).
      if (state && !(phrase.length <= 2)) {
        states.add(state);
      } else if (city) {
        cities.add(city.city);
      } else {
        continue;
      }
      for (let k = 0; k < size; k += 1) consumed.add(i + k);
    }
  }
  if (cities.size || states.size) {
    conditions.place = {
      ...(cities.size ? { cities: [...cities].slice(0, MAX_ITEMS) } : {}),
      ...(states.size ? { states: [...states].slice(0, MAX_ITEMS) } : {}),
    };
    understood.push({
      kind: 'place',
      label: 'Where',
      values: [...cities, ...states].map(titleCase),
    });
  }

  // --- everything else is a word to look for: AND by default, OR where the sentence says "or" ---
  const tokens = words.filter((w, i) => !consumed.has(i)).map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''));
  const usable = (w: string | undefined): w is string => !!w && WORD.test(w) && !STOP.has(w);
  const either = new Set<string>();
  tokens.forEach((token, i) => {
    if (token !== 'or') return;
    let before = i - 1;
    while (before >= 0 && !usable(tokens[before]) && tokens[before] !== 'or') before -= 1;
    let after = i + 1;
    while (after < tokens.length && !usable(tokens[after]) && tokens[after] !== 'or') after += 1;
    if (usable(tokens[before]) && usable(tokens[after])) {
      either.add(tokens[before]!);
      either.add(tokens[after]!);
    }
  });
  const every: string[] = [];
  for (const token of tokens) {
    if (usable(token) && !either.has(token) && !every.includes(token)) every.push(token);
  }
  const any = [...either];

  if (every.length + any.length > MAX_ITEMS * 2) {
    ignored.push({ text: '', level: 'unsupported', reason: `An alert can look for up to ${MAX_ITEMS} words in each list. The rest were left out.` });
  }
  const describe = (list: string[], which: 'words_all' | 'words_any') => {
    const skills = list.filter((w) => SKILLS.has(w));
    const plain = list.filter((w) => !SKILLS.has(w));
    if (plain.length) understood.push({ kind: which, label: which === 'words_all' ? 'Mentions all of' : 'Mentions any of', values: plain });
    if (skills.length) understood.push({ kind: 'skills', label: which === 'words_all' ? 'Skills (all of)' : 'Skills (any of)', values: skills });
  };
  if (every.length) {
    conditions.keywordsAll = every.slice(0, MAX_ITEMS);
    describe(conditions.keywordsAll, 'words_all');
  }
  if (any.length) {
    conditions.keywords = any.slice(0, MAX_ITEMS);
    describe(conditions.keywords, 'words_any');
  }

  if (Object.keys(conditions).length === 0) {
    const unsupported = ignored.find((i) => i.level === 'unsupported');
    throw new BadRequestException(
      unsupported
        ? `${unsupported.reason}`
        : 'We could not find anything to look for. Try something like "Data Analyst jobs in Chennai" or "hackathons in Tamil Nadu".',
    );
  }

  return { conditions, understood, ignored, suggestedName: nameFrom(text) };
}

function nameFrom(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim().replace(/[.!?]+$/, '').replace(/^(?:show me|notify me(?: about)?|tell me(?: about)?|alert me(?: about)?)\s+/i, '');
  const named = flat.charAt(0).toUpperCase() + flat.slice(1);
  if (named.length <= 60) return named;
  const cut = named.slice(0, 57);
  const atWord = cut.lastIndexOf(' ');
  return `${(atWord > 30 ? cut.slice(0, atWord) : cut).trimEnd()}...`;
}
