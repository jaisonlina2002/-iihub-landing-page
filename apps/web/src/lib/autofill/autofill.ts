import { generateSummary } from "@/lib/pdf/summary";

import {
  buildDescription,
  companyIn,
  emailsIn,
  phonesIn,
  roleTitleIn,
  sanitizeExtractedText,
  skillsIn,
  synonymsFor,
} from "./fields";

/**
 * Document → form values for the create-post screen.
 *
 * Pure and schema-driven: it is handed the selected type's own fields (key,
 * label, kind, options — see `fieldsForAutofill`) and looks each one up in the
 * document by its label, its key and a few common synonyms, then converts the
 * value to what that kind of field accepts:
 *
 *   text / textarea  the value as written (clipped to the input's limit)
 *   number           "₹35,000" → "35000", "5 lakh" → "500000", "35k" → "35000"
 *   date             "10 January 2027", "Jan 10, 2027", "10/01/2027" → "2027-01-10"
 *   url              the first http(s) link next to the label (or a well-known host)
 *   select / choice  only an option the field really offers, else nothing
 *
 * Labels are found as "Label: value", "Label — value", "Label | value", or a
 * label alone on a line with its value on the next (flyers, posters).
 *
 * Besides the type's fields it proposes the shared title, a Description
 * (`generateSummary`, shaped by the post's domain), tags, and the Code &
 * Document Hub links and patent status.
 *
 * Nothing found means nothing proposed: a field missing from the document is
 * simply absent from the result, never an error. The caller decides what to
 * apply (the create page only fills fields that are still empty).
 */

export type AutofillKind = "text" | "textarea" | "number" | "date" | "url" | "select" | "choice";

export interface AutofillField {
  key: string;
  label: string;
  kind: AutofillKind | string;
  /** For select / choice: the values the field accepts, with their labels. */
  options?: readonly { value: string; label: string }[];
}

export type PatentStatus = "NONE" | "READY_FOR_PATENT" | "PATENTED";

export const HUB_KEYS = ["documentPdfUrl", "githubRepoUrl", "googleDriveUrl", "demoVideoUrl", "patentStatus"] as const;
export type HubKey = (typeof HUB_KEYS)[number];

export interface AutofillResult {
  title?: string;
  body?: string;
  tags: string[];
  /** The type's own fields, by key. */
  fields: Record<string, string>;
  /** Code & Document Hub links and the patent status. */
  hub: Partial<Record<HubKey, string>>;
}

const TITLE_MAX = 120;
const TEXT_MAX = 300;
const TEXTAREA_MAX = 1000;
const MAX_TAGS = 8;

/* ------------------------------------------------------------ helpers */

/** "Work mode", "work_mode", "workMode" → "work mode". */
function norm(text: string): string {
  return text
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_\-/]+/g, " ")
    .replace(/[^a-z0-9 ]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

const squash = (text: string) => norm(text).replace(/ /g, "");

/** Common other names for field keys the schemas use; matched by key or by label. */
const SYNONYMS: Record<string, readonly string[]> = {
  mentor: ["mentor", "faculty mentor", "project mentor", "guide", "project guide", "supervisor"],
  guide: ["guide", "project guide", "faculty guide", "mentor", "supervisor"],
  supervisor: ["supervisor", "guide", "advisor", "adviser", "research supervisor"],
  institution: ["institution", "institute", "college", "university", "organisation", "organization"],
  university: ["university", "institute", "institution", "college"],
  teamMembers: ["team members", "team", "members", "project members", "submitted by", "authors", "author"],
  stipend: ["stipend", "monthly stipend", "compensation", "pay"],
  salary: ["salary", "ctc", "package", "compensation", "pay"],
  duration: ["duration", "internship duration", "period", "tenure"],
  location: ["location", "city", "place", "based in", "job location"],
  venue: ["venue", "location", "place"],
  workMode: ["work mode", "mode of work", "work type", "mode", "work arrangement"],
  mode: ["mode", "event mode", "format", "mode of event"],
  company: ["company", "organisation", "organization", "employer", "hiring company", "company name"],
  organiser: ["organiser", "organizer", "organised by", "organized by", "hosted by", "conducted by"],
  deadline: ["deadline", "last date", "apply by", "last date to apply", "closing date", "application deadline"],
  registerBy: ["register by", "registration deadline", "last date to register", "registration closes", "deadline"],
  applyBy: ["apply by", "last date to apply", "application deadline", "deadline"],
  startDate: ["start date", "starts on", "event date", "date", "dates", "from"],
  endDate: ["end date", "ends on", "to"],
  prize: ["prize", "prize pool", "prizes", "cash prize", "total prize", "reward"],
  reward: ["reward", "rewards", "prize", "prizes", "cash prize"],
  bounty: ["bounty", "prize", "reward"],
  teamSize: ["team size", "team of", "members per team"],
  eligibility: ["eligibility", "who can apply", "who can participate", "eligibility criteria"],
  skills: ["skills", "skills required", "required skills", "key skills", "tech stack", "technologies", "technology stack"],
  domain: ["domain", "field", "area", "research area", "sector", "domain field"],
  experience: ["experience", "experience required", "years of experience"],
  employment: ["employment type", "job type", "employment"],
  budget: ["budget", "project budget", "pay"],
  fundingType: ["funding type", "type of funding", "grant type"],
  grantSize: ["grant size", "grant amount", "funding amount", "amount", "funding"],
  funding: ["funding", "funding stage", "funds raised", "raised"],
  degree: ["degree", "programme", "program", "course"],
  defenceDate: ["defence date", "defense date", "viva date", "viva"],
  projectStatus: ["project status", "status", "current status", "stage"],
  productStage: ["product stage", "stage", "current stage"],
  stage: ["stage", "current stage", "status"],
  ip: ["ip", "ip status", "intellectual property", "licence", "license"],
  department: ["department", "team", "function"],
  incubator: ["incubator", "incubated at", "incubation"],
  lookingFor: ["looking for", "seeking", "we need"],
  registerLink: ["register", "registration link", "register at", "register here", "apply link"],
  applyLink: ["apply", "apply link", "apply at", "apply here", "application link"],
  archive: ["archive", "thesis link", "repository", "shodhganga", "link"],
};

/** Words of a select option that also mean it ("Remote" ← "work from home"). */
const OPTION_ALIASES: Record<string, readonly string[]> = {
  remote: ["remote", "work from home", "wfh", "online", "virtual"],
  onsite: ["onsite", "on site", "in office", "in person", "office", "offline"],
  hybrid: ["hybrid"],
  online: ["online", "virtual", "remote"],
  offline: ["offline", "in person", "on campus", "onsite"],
  fulltime: ["full time", "fulltime", "permanent"],
  parttime: ["part time", "parttime"],
};

const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"'()\[\]{}]+|\b(?:github\.com|gitlab\.com|bitbucket\.org|drive\.google\.com|docs\.google\.com|youtu\.be|youtube\.com|vimeo\.com|loom\.com)\/[^\s<>"'()\[\]{}]+/gi;

function urlsIn(text: string): string[] {
  return (text.match(URL_RE) ?? []).map((raw) => {
    const trimmed = raw.replace(/[.,;:!?'"’”)\]]+$/, "");
    return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed.replace(/^www\./i, "www.")}`;
  });
}

function clipText(text: string, max: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${space > max * 0.6 ? cut.slice(0, space) : cut}…`;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function iso(y: number, m: number, d: number): string | undefined {
  if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1 || d > 31) return undefined;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1) return undefined; // 31 Feb
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** The first date in the text, as YYYY-MM-DD (DD/MM/YYYY is read the Indian way). */
export function parseDate(text: string): string | undefined {
  let m = text.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = text.match(/\b(\d{1,2})(?:st|nd|rd|th)?[\s\-.]+([A-Za-z]{3,9})\.?,?[\s\-.]+(\d{4})\b/);
  if (m) {
    const month = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase());
    if (month >= 0) return iso(+m[3], month + 1, +m[1]);
  }
  m = text.match(/\b([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/);
  if (m) {
    const month = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase());
    if (month >= 0) return iso(+m[3], month + 1, +m[2]);
  }
  m = text.match(/\b(\d{1,2})[/.](\d{1,2})[/.](\d{4})\b/);
  if (m) return iso(+m[3], +m[2], +m[1]);
  return undefined;
}

/** The first amount in the text as plain digits: "₹ 35,000/month" → "35000", "5 lakh" → "500000". */
export function parseNumber(text: string): string | undefined {
  const m = text.match(/(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|lakhs?|lacs?|l|crores?|cr)?\b/i);
  if (!m) return undefined;
  const base = Number(m[1].replace(/,/g, ""));
  if (!Number.isFinite(base)) return undefined;
  const unit = (m[2] ?? "").toLowerCase();
  const factor = /^(k|thousand)$/.test(unit)
    ? 1_000
    : /^(lakhs?|lacs?|l)$/.test(unit)
      ? 100_000
      : /^(crores?|cr)$/.test(unit)
        ? 10_000_000
        : 1;
  return String(Math.round(base * factor));
}

/* ----------------------------------------------------- label/value scan */

interface Pair {
  label: string; // normalised
  value: string;
}

/** Every "Label: value" in the document, plus "Label" lines followed by their value line. */
function pairsOf(lines: string[], knownLabels: Set<string>): Pair[] {
  const pairs: Pair[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // The colon of "https://" is never a label separator.
    const inline = line.match(/^\s*[•\-*]?\s*([A-Za-z][A-Za-z0-9 /&()'.,-]{0,48}?)\s*(?::(?!\/\/)|\s[–—|-]\s|\s?[–—|]\s?)\s*(.+)$/);
    if (inline && !/\bhttps?$/i.test(inline[1].trim())) {
      pairs.push({ label: norm(inline[1]), value: inline[2].trim() });
      continue;
    }
    // A flyer's "Prize Pool" on one line and "₹5,00,000" on the next.
    const alone = norm(line);
    if (alone && alone.split(" ").length <= 5 && knownLabels.has(alone)) {
      const next = lines.slice(i + 1).find((l) => l.trim() !== "");
      if (next && next.trim().length <= 160 && !knownLabels.has(norm(next))) {
        pairs.push({ label: alone, value: next.trim() });
      }
    }
  }
  return pairs;
}

function namesFor(field: Pick<AutofillField, "key" | "label">, typeId: string): string[] {
  const names = [
    norm(field.label),
    norm(field.key),
    ...(SYNONYMS[field.key] ?? []).map(norm),
    ...synonymsFor(typeId, field.key).map(norm),
  ];
  return Array.from(new Set(names.filter(Boolean)));
}

/** The value for the first of `names` the document labels (exact names win over looser ones). */
function lookup(pairs: Pair[], names: string[]): string | undefined {
  for (const name of names) {
    const exact = pairs.find((p) => p.label === name);
    if (exact) return exact.value;
  }
  // Looser match only for multi-word names: "faculty mentor" may sit inside
  // "faculty mentor name", but "apply" must not match "last date to apply".
  for (const name of names) {
    if (!name.includes(" ")) continue;
    const loose = pairs.find((p) => p.label.startsWith(`${name} `) || p.label.endsWith(` ${name}`));
    if (loose) return loose.value;
  }
  return undefined;
}

function matchOption(value: string, options: readonly { value: string; label: string }[]): string | undefined {
  const v = squash(value);
  if (!v) return undefined;
  // Exact first, then "the value mentions the option", then aliases.
  const exact = options.find((o) => squash(o.label) === v || squash(o.value) === v);
  if (exact) return exact.value;
  const mentioned = options.filter((o) => {
    const words = [squash(o.label), squash(o.value)].filter((w) => w.length >= 3);
    return words.some((w) => v.includes(w));
  });
  if (mentioned.length === 1) return mentioned[0].value;
  const nv = ` ${norm(value)} `;
  const viaAlias = options.filter((o) =>
    (OPTION_ALIASES[squash(o.label)] ?? OPTION_ALIASES[squash(o.value)] ?? []).some((alias) => nv.includes(` ${alias} `)),
  );
  return viaAlias.length === 1 ? viaAlias[0].value : undefined;
}

function convert(field: AutofillField, raw: string): string | undefined {
  const value = raw.trim();
  if (!value) return undefined;
  switch (field.kind) {
    case "number":
      return parseNumber(value);
    case "date":
      return parseDate(value);
    case "url":
      return urlsIn(value)[0];
    case "select":
    case "choice":
      return field.options?.length ? matchOption(value, field.options) : undefined;
    case "textarea":
      return clipText(value, TEXTAREA_MAX);
    default:
      return clipText(value, TEXT_MAX);
  }
}

/* --------------------------------------------- title, tags, hub, links */

const TITLE_NAMES = ["title", "project title", "paper title", "thesis title", "job title", "position", "role", "event", "event name", "hackathon", "name of the project", "startup name", "challenge", "internship role", "job role", "role title", "designation", "position title", "open position", "open role"].map(norm);
const TAG_NAMES = ["keywords", "key words", "tags", "index terms", "hashtags", "topics"].map(norm);

function titleOf(lines: string[], pairs: Pair[], roleTitle: string | undefined): string | undefined {
  // A poster's role headline ("AI Development Internship") is the strongest
  // signal; a labelled title ("Job title: …") never looks like a headline, so
  // it is still honoured when the role scan finds nothing.
  if (roleTitle) return clipText(roleTitle, TITLE_MAX);
  const labelled = lookup(pairs, TITLE_NAMES);
  if (labelled) return clipText(labelled, TITLE_MAX);
  // The first real line of the document: a headline, not a label, link or page number.
  for (const line of lines.slice(0, 6)) {
    const t = line.trim();
    if (t.length < 4 || t.length > TITLE_MAX) continue;
    if (/[:|]/.test(t) || urlsIn(t).length > 0 || /^\d+$/.test(t)) continue;
    if (/^(abstract|introduction|contents|table of contents)$/i.test(t)) continue;
    return t;
  }
  return undefined;
}

function tagsOf(pairs: Pair[]): string[] {
  const raw = lookup(pairs, TAG_NAMES);
  if (!raw) return [];
  const tags = raw
    .split(/[,;|•·#]/)
    .map((t) => t.replace(/[.]+$/, "").trim())
    .filter((t) => t.length >= 2 && t.length <= 30);
  return Array.from(new Set(tags.map((t) => t.toLowerCase()))).slice(0, MAX_TAGS);
}

const HUB_HOSTS: Record<Exclude<HubKey, "patentStatus">, RegExp> = {
  githubRepoUrl: /^https?:\/\/(?:www\.)?(?:github\.com|gitlab\.com|bitbucket\.org)\/[^/\s]+\/[^/\s]+/i,
  googleDriveUrl: /^https?:\/\/(?:drive|docs)\.google\.com\//i,
  demoVideoUrl: /^https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch|shorts|embed)|youtu\.be\/|vimeo\.com\/\d|loom\.com\/share)/i,
  documentPdfUrl: /^https?:\/\/[^\s]+\.pdf(?:[?#][^\s]*)?$/i,
};

export function patentStatusIn(text: string): PatentStatus | undefined {
  const t = text.toLowerCase();
  if (/\b(not patented|no patent|patent: no|patent status: none|no ip filed)\b/.test(t)) return "NONE";
  if (/\b(patent (?:pending|filed|applied)|provisional patent|patent application|ready for patent|filed (?:a|for) patent|patent applied for)\b/.test(t)) {
    return "READY_FOR_PATENT";
  }
  if (/\b(patented|patent granted|granted patent|patent no\.?|patent number)\b/.test(t)) return "PATENTED";
  return undefined;
}

function hubOf(text: string): AutofillResult["hub"] {
  const hub: AutofillResult["hub"] = {};
  const urls = urlsIn(text);
  for (const key of Object.keys(HUB_HOSTS) as Exclude<HubKey, "patentStatus">[]) {
    const found = urls.find((u) => HUB_HOSTS[key].test(u));
    if (found) hub[key] = found;
  }
  const patent = patentStatusIn(text);
  if (patent) hub.patentStatus = patent;
  return hub;
}

/* --------------------------------------------------------------- main */

/** Everything this document can fill in for a post of `typeId` with these fields. */
export function autofillFromText(rawText: string, typeId: string, fields: readonly AutofillField[]): AutofillResult {
  // Hygiene first: OCR glyph soup and broken ligatures are gone before any
  // label is matched or the Description is summarised (fields.ts).
  const text = sanitizeExtractedText(rawText);
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const result: AutofillResult = { tags: [], fields: {}, hub: {} };
  if (lines.length === 0) return result;

  const known = new Set<string>([...TITLE_NAMES, ...TAG_NAMES, ...fields.flatMap((field) => namesFor(field, typeId))]);
  const pairs = pairsOf(lines, known);

  const roleTitle = roleTitleIn(text);
  result.title = titleOf(lines, pairs, roleTitle);

  for (const field of fields) {
    const raw = lookup(pairs, namesFor(field, typeId));
    let value = raw ? convert(field, raw) : undefined;
    // A link field with no link beside its label: a link on a line that names it.
    if (!value && field.kind === "url") {
      const words = namesFor(field, typeId).filter((n) => n.length >= 4);
      const line = lines.find((l) => urlsIn(l).length > 0 && words.some((w) => ` ${norm(l)} `.includes(` ${w} `)));
      if (line) value = urlsIn(line)[0];
    }
    // Smart fallbacks for what a flyer states without a label:
    //   company  a brand anchor or an email's own domain ("I2HUB")
    //   skills   the document's known-skill vocabulary, as a tag list
    //   apply    the contact email, as a mailto: link
    if (!value && field.kind !== "select" && field.kind !== "choice") {
      if (field.key === "company") value = companyIn(text);
      if (field.key === "skills") {
        const skills = skillsIn(text);
        if (skills.length > 0) value = skills.join(", ");
      }
      if (field.kind === "url" && field.key === "applyLink") {
        const email = emailsIn(text)[0];
        if (email) value = `mailto:${email}`;
      }
    }
    if (value) result.fields[field.key] = value;
  }

  // The Description: the document's own sections in the house style, with the
  // contact details (phone/email/apply link) as the closing section. When the
  // document has neither sections nor contact lines, the domain summariser's
  // output is formatted the same way.
  const phone = phonesIn(text)[0];
  let phoneLabel: string | undefined;
  if (phone) {
    const label = pairs.find((p) => p.value.replace(/\D/g, "").includes(phone.replace(/\D/g, "")))?.label ?? "";
    phoneLabel = /whats\s?app/.test(label) ? "WhatsApp" : /(?:call|phone|mobile|tel|contact)/.test(label) ? "Phone" : undefined;
  }
  const contact = {
    phone,
    phoneLabel,
    email: emailsIn(text)[0],
    applyUrl: result.fields.applyLink,
  };
  const structured = buildDescription(text, {
    knownLabels: known,
    title: result.title,
    roleTitle,
    contact,
  });
  let body = structured;
  if (!body) {
    const summary = generateSummary(text, typeId);
    if (summary) body = withOpener(formatSummarySections(summary), result.title);
  }
  if (body) result.body = body;

  result.tags = tagsOf(pairs);
  result.hub = hubOf(text);
  return result;
}

/** The domain summariser's sections, in the same emoji style as buildDescription. */
const SECTION_EMOJI = ["🎯", "💡", "💼", "🛡️"] as const;

function formatSummarySections(summary: string): string {
  const lines = summary.split("\n");
  const out: string[] = [];
  let index = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    if (line.startsWith("•")) {
      out.push(line);
      continue;
    }
    const next = lines.slice(i + 1).find((l) => l.trim() !== "");
    if (next?.trim().startsWith("•")) {
      out.push(`${SECTION_EMOJI[index++ % SECTION_EMOJI.length]} ${line}:`);
    } else {
      out.push(line.replace(/^([^A-Za-z]*)([a-z])/, (_all, lead: string, letter: string) => `${lead}${letter.toUpperCase()}`));
    }
  }
  return out.join("\n");
}

/** Names the post above its Description — unless the text already opens with it. */
function withOpener(body: string, title: string | undefined): string {
  if (!title) return body;
  const head = title.slice(0, 24).toLowerCase();
  if (body.toLowerCase().startsWith(head)) return body;
  return `🚀 ${title}\n\n${body}`;
}
