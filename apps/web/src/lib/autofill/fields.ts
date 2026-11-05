import { isChoiceOptions, schemaFor, selectOptions } from "@/lib/posts/post-schema";

import type { AutofillField } from "./autofill";

/**
 * The selected type's own fields, as the auto-fill engine needs them: key,
 * label, kind and — for select / choice fields — exactly the options the
 * form offers, so a detected value can only ever be one of them.
 */
export function fieldsForAutofill(typeId: string): AutofillField[] {
  return schemaFor(typeId).fields.map((field) => {
    if (field.kind === "select") {
      return {
        key: field.key,
        label: field.label,
        kind: field.kind,
        options: selectOptions(field).map((o) => ({ value: o, label: o })),
      };
    }
    if (field.kind === "choice" && field.options && isChoiceOptions(field.options)) {
      return {
        key: field.key,
        label: field.label,
        kind: field.kind,
        options: field.options.map((o) => ({ value: o.value, label: o.label })),
      };
    }
    return { key: field.key, label: field.label, kind: field.kind };
  });
}

/* ------------------------------------------------- per-type label maps */

/**
 * Extra document labels per post type, so a flyer, brief or report written
 * with its own words reaches the right field OF THAT TYPE: "Salary range" and
 * "Application link" land in job_opening's `salary` and `applyLink`,
 * "Company name" in internship_opening's `company`, and so on for all 15
 * types (the spec's Job/Internship and Project/Thesis/Paper mappings among
 * them). Only labels a type really has appear here — a name never found in
 * the document simply fills nothing, exactly as before.
 *
 * These are LABELS (what heads a value), never option values: "Remote" as a
 * value is already the select engine's own alias table, and treating an
 * option word as a label would let a stray line invent a field.
 */
export const TYPE_SYNONYMS: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>> = {
  ug_stem_project: {
    institution: ["college", "institute", "university", "institution name", "college name"],
    domain: ["domain", "subject area", "discipline", "field of work"],
    mentor: ["faculty mentor", "mentor name", "project mentor", "guide"],
    teamMembers: ["team", "project team", "submitted by", "authors", "member names"],
    projectStatus: ["status", "current status", "project stage", "stage"],
    ip: ["ip status", "ip protection", "patent status", "intellectual property"],
    repo: ["repository", "repo link", "github link", "schematics link", "code link"],
  },
  pg_project: {
    institution: ["university", "institute", "college", "institution name"],
    specialisation: ["specialisation", "specialization", "specialty", "focus area"],
    guide: ["guide", "thesis guide", "supervisor", "mentor name"],
    teamMembers: ["team", "project team", "submitted by", "authors"],
    projectStatus: ["stage", "status", "current stage"],
    results: ["results", "benchmarks", "results link", "data logs", "dataset link"],
  },
  thesis: {
    university: ["university", "institution", "college", "accredited institution"],
    degree: ["degree", "programme", "program", "degree pursued"],
    supervisor: ["supervisor", "guide", "research supervisor", "mentor"],
    defenceDate: ["defence date", "defense date", "viva date", "viva", "oral exam date"],
    field: ["field", "field of study", "research area", "discipline", "subject"],
    archive: ["archive", "doi", "shodhganga", "thesis link", "repository link"],
  },
  research_paper: {
    venue: ["venue", "journal", "conference", "published in", "proceedings"],
    publication: ["publication status", "status", "paper status", "review status"],
    coauthors: ["co authors", "coauthors", "authors", "written by"],
    area: ["research area", "area", "domain", "subject"],
    doi: ["doi", "paper link", "document link", "read paper"],
  },
  startup_idea: {
    stage: ["stage", "current stage", "startup stage", "venture stage"],
    lookingFor: ["looking for", "seeking", "we need", "co founder needed"],
    problem: ["problem", "problem statement", "pain point", "the need"],
    market: ["target market", "market", "customers", "market size"],
    location: ["location", "city", "based in"],
  },
  startup_venture: {
    productStage: ["product stage", "stage", "current stage"],
    funding: ["funding stage", "funding", "raised", "round raised"],
    team: ["team size", "team", "headcount", "members"],
    location: ["location", "city", "headquarters"],
    incubator: ["incubator", "incubated at", "accelerator", "hosted by"],
    deck: ["pitch deck", "deck", "deck link", "presentation link"],
  },
  problem_statement: {
    sponsor: ["sponsor", "industry sponsor", "organisation", "organization", "company", "issued by"],
    domain: ["domain", "area", "sector", "theme"],
    constraints: ["constraints", "technical constraints", "rules", "limitations"],
    criteria: ["evaluation criteria", "criteria", "judging criteria", "how judged"],
    bounty: ["bounty", "prize", "reward", "cash prize", "prize pool"],
    deadline: ["deadline", "submission deadline", "last date", "closes on"],
  },
  internship_opening: {
    company: ["company name", "organisation", "organization", "host", "employer", "hiring company", "host organisation", "host organization"],
    duration: ["duration", "internship duration", "period", "tenure"],
    stipend: ["stipend", "monthly stipend", "stipend per month", "pay", "compensation"],
    workMode: ["work mode", "mode of work", "work arrangement"],
    location: ["location", "city", "place", "office location"],
    skills: ["skills", "skills required", "required skills", "tech stack"],
    applyBy: ["apply by", "last date", "last date to apply", "application deadline"],
    applyLink: ["application link", "apply link", "apply here", "register link", "where to apply"],
  },
  job_opening: {
    company: ["company name", "companyName", "organisation", "organization", "employer", "hiring company"],
    department: ["department", "team", "department or team", "division", "function"],
    experience: ["experience", "experience required", "years of experience", "experience level"],
    employment: ["employment type", "employmentType", "job type", "type of employment"],
    workMode: ["work mode", "workMode", "mode of work", "work arrangement"],
    salary: ["salary range", "salaryRange", "ctc", "package", "compensation", "stipend", "pay"],
    location: ["location", "job location", "city", "work location", "place"],
    applyBy: ["apply by", "application deadline", "last date to apply", "closing date"],
    applyLink: ["application link", "applicationLink", "apply link", "apply here", "where to apply"],
  },
  freelance_gig: {
    scope: ["scope", "scope of work", "work scope", "engagement summary"],
    deliverables: ["deliverables", "outputs", "artifacts", "what you get"],
    budget: ["budget", "budget range", "max budget", "pay"],
    timeline: ["timeline", "duration", "timeframe"],
    paymentTerms: ["payment terms", "terms", "payment", "payout terms"],
    skills: ["skills", "skills needed", "required skills", "tech stack"],
    applyBy: ["apply by", "last date", "deadline", "closes on"],
    applyLink: ["apply link", "application link", "apply here"],
  },
  mentor_opportunity: {
    expertise: ["expertise", "domain expertise", "specialisation", "specialization"],
    availability: ["availability", "schedule", "slots open"],
    mode: ["mode", "format", "session mode"],
    cohort: ["mentees at a time", "cohort", "batch size", "mentees"],
    experience: ["experience", "years of experience", "background"],
    applyLink: ["booking link", "contact link", "apply link", "request link"],
  },
  hackathon: {
    organiser: ["organiser", "organizer", "organised by", "organized by", "host", "hosted by"],
    startDate: ["start date", "starts", "event date", "from date"],
    endDate: ["end date", "ends", "to date", "last day"],
    mode: ["mode", "event mode", "format"],
    venue: ["venue", "location", "place", "city"],
    tracks: ["tracks", "track", "themes", "categories"],
    teamSize: ["team size", "team of", "members per team"],
    prize: ["prize pool", "prize", "prizes", "cash prize"],
    registerBy: ["register by", "registration deadline", "last date to register"],
    registerLink: ["registration link", "register link", "register here", "sign up link"],
  },
  challenge_competition: {
    host: ["host", "host body", "organised by", "organized by", "conducted by"],
    reward: ["reward", "reward pool", "prize", "prizes", "cash prize"],
    stage1: ["stage 1 deadline", "round 1 deadline", "first deadline", "stage 1"],
    finalDate: ["final date", "result date", "finals date", "announcement date"],
    eligibility: ["eligibility", "who can enter", "who can apply", "eligible for"],
    briefs: ["problem briefs", "briefs", "brief link", "problem statements"],
    registerLink: ["registration link", "register link", "register here"],
  },
  funding_opportunity: {
    entity: ["entity", "disbursing entity", "funding body", "organisation", "organization", "ministry"],
    fundingType: ["funding type", "type of funding", "grant type"],
    grantSize: ["grant size", "amount", "funding amount", "grant amount"],
    deadline: ["deadline", "application deadline", "last date", "closes on"],
    eligibility: ["eligibility", "who can apply", "eligibility criteria"],
    applyLink: ["application link", "apply link", "apply here", "where to apply"],
  },
  lab_resource: {
    institute: ["institute", "hosting institute", "institution", "college", "facility"],
    equipment: ["equipment", "instrument", "machines", "make and model"],
    booking: ["booking terms", "booking", "access mode"],
    fee: ["slot fee", "fee", "cost", "charge", "price"],
    location: ["location", "room", "block", "address"],
    availability: ["availability", "hours", "timings", "open hours"],
    bookLink: ["booking link", "book here", "reserve link", "link"],
  },
};

/** This type's extra labels for one field key (empty when it has none). */
export function synonymsFor(typeId: string, key: string): readonly string[] {
  return TYPE_SYNONYMS[typeId]?.[key] ?? [];
}

/* ------------------------------------------------------- text hygiene */

const URL_LIKE = /(?:https?:\/\/|www\.)\S/i;

/** Broken ligatures and mojibake OCR hands us; expanded before anything reads the text. */
const LIGATURES: ReadonlyArray<readonly [RegExp, string]> = [
  [/ﬁ/g, "fi"], [/ﬂ/g, "fl"], [/ﬀ/g, "ff"], [/ﬃ/g, "ffi"], [/ﬄ/g, "ffl"],
  [/â€™/g, "'"], [/â€œ/g, '"'], [/â€/g, '"'], [/â€“/g, "–"], [/â€”/g, "—"],
  [/Ã—/g, "×"], [/ï¿½/g, "?"],
];

/** Punctuation and currency that belong in real sentences — not counted as garbage. */
const COMMON_PUNCT = /[.,;:!?'"%₹$()&+/\-–—@]/;

/** A line that is OCR/parser noise: glyph soup, symbol runs, page furniture. */
function isNoiseLine(line: string): boolean {
  const t = line.trim();
  if (t.length < 4) return t.length > 0 && !/\w/.test(t); // "|||", "===" — but "a=b" survives
  if (URL_LIKE.test(t)) return false; // a link line is never noise
  // `(a2 "= :: Ld …` — a quote touching another symbol, or a doubled colon.
  if (/["'][\s]*[=:]/.test(t) && !/[a-z]\s*["'][\s]*:/i.test(t)) return true;
  if (/::/.test(t)) return true;
  // Three or more adjacent symbols: "|||", "___", "^^^".
  if (/[^\w\s]{3,}/.test(t)) return true;
  if (/^page \d+(?:\s*(?:of|\/)\s*\d+)?$/i.test(t)) return true; // page furniture
  const words = t.split(/\s+/);
  const singles = words.filter((w) => /^[A-Za-z][.,;:]?$/.test(w)).length;
  // "L d Z H U B p s" — a run of one-letter fragments.
  if (words.length >= 5 && singles / words.length >= 0.6) return true;
  // ". FTE p ie \E i. os . \ Fa adh i HE J+ ny +. DEVELOPMENT" — poster rubble:
  // mostly one/two-letter and empty fragments around a few real words.
  if (words.length >= 6) {
    const stubs = words.filter((w) => (w.match(/[A-Za-z]/g) ?? []).length <= 2).length;
    if (stubs / words.length >= 0.5) return true;
  }
  // A garbage-symbol-to-alphabet ratio above 30% is decoration, not text:
  // dangling backslashes, math operators, box-drawing — the common sentence
  // punctuation (dots, commas, ₹, %, brackets) is exempt so values survive.
  const letters = (t.match(/[A-Za-z]/g) ?? []).length;
  const garbage = (t.match(/[^\w\s]/g) ?? []).filter((ch) => !COMMON_PUNCT.test(ch)).length;
  if (letters > 0 && garbage / letters > 0.3) return true;
  const digits = (t.match(/\d/g) ?? []).length;
  return letters === 0 && digits === 0; // a line of pure glyphs
}

/**
 * The extracted text, cleaned before anything maps or summarises it: control
 * characters, broken ligatures and mojibake go, OCR glyph-soup lines such as
 * `(a2 "= :: Ld ZHUB PS nic` are dropped, consecutive duplicate lines (a
 * repeated header or footer) collapse, and spacing is normalised. Everything
 * a person wrote survives verbatim — nothing is invented, translated or
 * reordered, so labels still match exactly as they were typed.
 */
/** Glyphs OCR scatters around real words: backslashes, math operators, decoration. */
function stripGlyphs(line: string): string {
  return line
    .replace(/\\+/g, " ")
    .replace(/[=^~<>|]+/g, " ")
    // "C++" survives; every other plus is an isolated math operator.
    .replace(/\+\+/g, "\uE000")
    .replace(/\+/g, " ")
    .replace(/\uE000/g, "++")
    .replace(/[ \t]+/g, " ");
}

export function sanitizeExtractedText(rawText: string): string {
  let text = (rawText ?? "").replace(/\r\n?/g, "\n");
  text = text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b-\u200f\u2060\uFEFF]/g, "");
  text = text.replace(/\u00a0/g, " ").replace(/[’‘]/g, "'");
  for (const [pattern, replacement] of LIGATURES) text = text.replace(pattern, replacement);

  const kept: string[] = [];
  for (const raw of text.split("\n")) {
    // The glyph strip runs per line, so a line that was pure decoration
    // ("|||", "\ E +") dies as noise instead of becoming a paragraph break.
    const line = stripGlyphs(raw).replace(/\s+$/g, "");
    if (line.trim() === "") {
      if (raw.trim() !== "") continue; // was symbols-only: dropped
      if (kept.length > 0 && kept[kept.length - 1] !== "") kept.push("");
      continue;
    }
    if (isNoiseLine(line)) continue;
    if (kept.length > 0 && kept[kept.length - 1] === line.trim()) continue; // repeated header/footer
    kept.push(line.trim());
  }
  while (kept.length > 0 && kept[kept.length - 1] === "") kept.pop();
  return kept.join("\n").replace(/\n{3,}/g, "\n\n");
}

/* --------------------------------------------- contact + smart extractors */

const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/g;
const PHONE_RE = /(?:\+?91[\s-]?)?\b[6-9]\d{4}[\s-]?\d{5}\b|\b0\d{2,4}[\s-]\d{6,8}\b/g;
const FREE_MAIL_HOSTS = /^(?:gmail|googlemail|yahoo|ymail|hotmail|outlook|live|rediffmail|icloud|protonmail|proton)\./i;
const HAS_EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}/;
const HAS_PHONE = /(?:\+?91[\s-]?)?\b[6-9]\d{4}[\s-]?\d{5}\b|\b0\d{2,4}[\s-]\d{6,8}\b/;

/** Every email address in the text, lower-cased, deduplicated, in order. */
export function emailsIn(text: string): string[] {
  return Array.from(new Set((text.match(EMAIL_RE) ?? []).map((email) => email.toLowerCase())));
}

/** Every phone number (Indian mobile and landline shapes), as written. */
export function phonesIn(text: string): string[] {
  return Array.from(
    new Set((text.match(PHONE_RE) ?? []).map((p) => p.trim()).filter((p) => p.replace(/\D/g, "").length >= 10)),
  );
}

/** "[Keyword] Internship", "[Keyword] Developer / Engineer / Analyst…" — a flyer's role headline. */
const ROLE_KEYWORD = /\b(?:internship|intern|developer|engineer|analyst|associate|executive|manager|trainee|consultant|designer|architect|specialist|administrator|programmer|technician)\b/i;
const ROLE_LABEL_WORDS = new Set([
  "internship", "intern", "role", "job", "position", "opening", "vacancy", "title", "the", "a", "an", "for", "at", "our", "new", "hiring",
]);
const ROLE_KEYWORD_WEIGHT: Record<string, number> = { internship: 2, intern: 2 };

/**
 * The poster's role headline ("AI Development Internship"), from a line that
 * names a role, is headline-cased and is not merely the words "Internship
 * Role"/"Job Position" itself. Labelled values ("Job title: …") win elsewhere;
 * a line with a colon is a label, never a headline.
 */
export function roleTitleIn(text: string): string | undefined {
  let best: { line: string; weight: number } | undefined;
  for (const raw of text.split("\n")) {
    const line = raw.trim().replace(/[.\s]+$/, "");
    if (!line || line.length > 60 || line.split(/\s+/).length > 9) continue;
    if (/[:|@]|\bhttps?:\/\//i.test(line) || /\d/.test(line)) continue;
    const keyword = line.match(ROLE_KEYWORD)?.[0]?.toLowerCase();
    if (!keyword) continue;
    const alpha = line.split(/\s+/).filter((w) => /[A-Za-z]/.test(w));
    if (alpha.length === 0) continue;
    const caps = alpha.filter((w) => /^[A-Z0-9]/.test(w)).length;
    if (caps / alpha.length < 0.6) continue; // a sentence, not a headline
    if (line.split(/\s+/).every((w) => ROLE_LABEL_WORDS.has(w.toLowerCase()))) continue;
    const weight = ROLE_KEYWORD_WEIGHT[keyword] ?? 1;
    if (!best || weight > best.weight) best = { line, weight };
  }
  return best?.line;
}

/** Top-level branding anchors — I2HUB posters lead with the hub's own name. */
const BRAND_ANCHORS: ReadonlyArray<RegExp> = [/indian innovators hub/i, /\bI2\s?HUB\b/i, /\bII\s?HUB\b/i];

/**
 * The company behind the document: a brand anchor ("I2HUB", "IIHub", "Indian
 * Innovators Hub"), else the domain of an email on its own mail server
 * (hr@acme-robotics.com → "Acme Robotics"); free mail hosts (gmail…) name no
 * company and are skipped.
 */
export function companyIn(text: string): string | undefined {
  for (const pattern of BRAND_ANCHORS) {
    const found = text.match(pattern);
    if (found) return found[0].replace(/\s+/g, " ").trim();
  }
  for (const email of emailsIn(text)) {
    const domain = email.split("@")[1] ?? "";
    if (FREE_MAIL_HOSTS.test(domain)) continue;
    const prefix = (domain.split(".")[0] ?? "").replace(/[-_]+/g, " ").trim();
    if (prefix.length >= 3) {
      return prefix
        .split(" ")
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(" ");
    }
  }
  return undefined;
}

/** Skills a poster commonly lists; longest phrases first, so the specific wins. */
const SKILL_VOCAB = [
  "Generative AI", "Machine Learning", "Deep Learning", "Computer Vision", "Plagiarism Detection",
  "Document Summarization", "Chatbot Development", "Prompt Engineering", "Embedded Systems",
  "Cloud Computing", "Ethical Hacking", "Digital Marketing", "Content Writing", "Data Science",
  "Data Analytics", "Data Analysis", "Web Development", "App Development", "Full Stack", "PCB Design",
  "Raspberry Pi", "Power BI", "CAN Bus", "Next.js", "Node.js", "Chatbot", "Plagiarism", "Cybersecurity",
  "Blockchain", "Embedded C", "SolidWorks", "JavaScript", "TypeScript", "PostgreSQL", "MongoDB",
  "Firebase", "Kubernetes", "AutoCAD", "Flutter", "Android", "Kotlin", "GitHub", "Python", "Excel",
  "Figma", "UI/UX", "React", "Express", "MySQL", "Docker", "STM32", "MATLAB", "Arduino", "AWS",
  "Azure", "Robotics", "IoT", "SEO", "BMS", "NLP", "LLM", "AI",
].sort((a, b) => b.split(" ").length - a.split(" ").length || b.length - a.length);

const escapeRe = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The skills the document mentions, from the vocabulary above, in the order
 * they appear (as written in the vocabulary, so "chatbot" → "Chatbot" for a
 * tag input). A skill inside an already-found longer phrase is not repeated.
 */
export function skillsIn(text: string): string[] {
  const found: { skill: string; at: number }[] = [];
  for (const skill of SKILL_VOCAB) {
    const pattern = new RegExp(
      `(^|[^A-Za-z])${escapeRe(skill).replace(/ /g, "\\s+")}(?:s|es)?(?=$|[^A-Za-z])`,
      "i",
    );
    const at = text.search(pattern);
    if (at < 0) continue;
    const lower = skill.toLowerCase();
    if (found.some((f) => {
      const fl = f.skill.toLowerCase();
      return fl === lower || fl.split(" ").includes(lower) || lower.split(" ").includes(fl);
    })) {
      continue;
    }
    found.push({ skill, at });
    if (found.length >= 12) break;
  }
  return found
    .sort((a, b) => a.at - b.at)
    .slice(0, 8)
    .map((f) => f.skill);
}

/* ------------------------------------------------- the description builder */

const OPENER_EMOJI = "🚀";
const SECTION_EMOJI = ["🎯", "💡", "💼", "🛡️"] as const;
const CONTACT_EMOJI = "📍";
const SECTION_BULLET_MAX = 8;
const SECTION_MAX = 6;
/** A bullet longer than this is a paragraph; keep its head, not the flood. */
const BULLET_MAX = 240;
const DESCRIPTION_MAX = 2500;

const clipBullet = (bullet: string): string => {
  if (bullet.length <= BULLET_MAX) return bullet;
  const cut = bullet.slice(0, BULLET_MAX - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > BULLET_MAX * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:]+$/, "")}…`;
};

/** Headings a poster or report uses for its content sections. */
const SECTION_WORDS = [
  "about", "about us", "about the role", "about the internship", "about the job", "about the company",
  "about the event", "overview", "role overview", "job summary", "description", "job description",
  "objective", "objectives", "goals", "purpose", "summary", "activities", "key activities",
  "development activities", "key development activities", "responsibilities", "key responsibilities",
  "roles and responsibilities", "duties", "what you will do", "what you will be doing", "deliverables",
  "scope", "scope of work", "requirements", "required skills", "skills", "skills required", "key skills",
  "technical skills", "qualifications", "eligibility", "eligibility criteria", "who can apply",
  "who can participate", "must have", "nice to have", "perks", "perks and benefits", "benefits",
  "highlights", "key highlights", "takeaways", "key takeaways", "training", "certification",
  "certifications", "projects", "modules", "curriculum", "agenda", "timeline", "schedule",
  "important dates", "key dates", "stipend", "salary", "compensation", "rewards", "prizes",
  "prizes and rewards", "contact", "contact us", "contact details", "reach us", "apply", "how to apply",
  "application process", "to apply", "register", "registration", "how to register", "abstract",
  "introduction", "methodology", "methods", "approach", "results", "outcomes", "findings",
  "conclusion", "conclusions", "problem statement", "experimental setup", "implementation",
  "system design", "technology stack", "tech stack", "theme", "tracks", "venue", "location",
  "duration", "work mode", "mode", "team size", "criteria", "evaluation", "rules", "guidelines",
  "faq", "faqs",
];
/** Sections that end the useful part of a document (their content is never wanted). */
const SECTION_BOUNDARY_WORDS = [
  "references", "bibliography", "acknowledgement", "acknowledgements", "acknowledgment",
  "acknowledgments", "table of contents", "contents", "list of figures", "list of tables",
  "keywords", "key words", "index terms", "declaration", "certificate",
];

const LIST_MARKER = /^\s*[•●▪◦‣■□➢►✓✔*\-–]\s+/;
const NUMBERED = /^(?:(?:\d+(?:\.\d+)*|[A-Za-z])[.)]\s+)/;
/** The same "Label: value" / "Label — value" shapes the field scanner reads. */
const PAIR_LINE = /^\s*[•\-*]?\s*([A-Za-z][A-Za-z0-9 /&()'.,-]{0,48}?)\s*(?::(?!\/\/)|\s[–—|-]\s|\s?[–—|]\s?)\s*(.+)$/;
const CONTACT_START = /^(?:whatsapp|phone|mobile|call|tel|email|mail|apply|application|register|registration|contact|visit|website|web|form|link)\b/i;

/** Lower-case letters and digits only — how headings and labels are compared. */
const wordsOf = (text: string) =>
  text.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

function sectionHeadingOf(line: string): { heading: string; kind: "section" | "boundary" } | null {
  const t = line.trim().replace(NUMBERED, "").replace(/[\s:\-–—|]+$/, "").trim();
  if (!t || t.length > 64 || t.split(/\s+/).length > 8) return null;
  if (/[.!?]$/.test(t) || /\bhttps?:\/\//i.test(t)) return null;
  const n = wordsOf(t);
  if (SECTION_BOUNDARY_WORDS.includes(n)) return { heading: t, kind: "boundary" };
  if (SECTION_WORDS.some((w) => n === w || (n.split(" ").length <= 3 && (n.startsWith(`${w} `) || n.endsWith(` ${w}`))))) {
    return { heading: t, kind: "section" };
  }
  return null;
}

function isContactLine(line: string): boolean {
  if (HAS_EMAIL.test(line) || HAS_PHONE.test(line)) return true;
  return /\bhttps?:\/\//i.test(line) && CONTACT_START.test(line);
}

const capitalize = (text: string) =>
  text.replace(/^([^A-Za-z]*)([a-z])/, (_all, lead: string, letter: string) => `${lead}${letter.toUpperCase()}`);

/** Contact details the builder appends as the final "Contact / Apply" section. */
export interface DescriptionContact {
  phone?: string;
  /** How the document itself labels the phone ("WhatsApp"), when it does. */
  phoneLabel?: string;
  email?: string;
  applyUrl?: string;
}

/**
 * The Description, built from the document's own sections in the house style:
 *
 *   🚀 <the headline / tagline>
 *
 *   🎯 <First section>:
 *   • its bullet items, one per line
 *
 *   💡 <Next section>:
 *   • …
 *
 *   📍 Contact / Apply:
 *   • WhatsApp: 90252 11603
 *   • Email: lihub.marketing@gmail.com
 *
 * The document's own headings name the sections (🎯 💡 💼 🛡️ in order);
 * contact details are collected from anywhere in the document. Lines the form
 * already captures (its labelled fields, the title, the brand anchor) do not
 * enter the description. Returns "" when the document has neither sections
 * nor contact details — the caller then falls back to its own summariser.
 */
export function buildDescription(
  text: string,
  opts: { knownLabels?: ReadonlySet<string>; title?: string; roleTitle?: string; contact?: DescriptionContact } = {},
): string {
  interface Section {
    heading: string;
    contact: boolean;
    bullets: string[];
  }
  const known = opts.knownLabels;
  const sections: Section[] = [];
  const intro: string[] = [];
  const contactLines: string[] = [];
  let current: Section | null = null;
  let stopped = false;

  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (!stopped) {
      const heading = sectionHeadingOf(line);
      if (heading) {
        if (heading.kind === "boundary") {
          stopped = true;
          current = null;
          continue;
        }
        const n = wordsOf(heading.heading);
        const isContact = /(?:^|\s)(?:contact|apply|register|reach us)(?:\s|$)/.test(n);
        current = { heading: heading.heading, contact: isContact, bullets: [] };
        if (sections.length < SECTION_MAX) sections.push(current);
        continue;
      }
    }
    if (stopped) continue;
    if (isContactLine(line)) {
      contactLines.push(line);
      continue;
    }
    if (known) {
      const pair = line.match(PAIR_LINE);
      if (pair && known.has(wordsOf(pair[1]))) continue;
      if (known.has(wordsOf(line))) continue; // a lone label and its value line belong to the form
    }
    if (BRAND_ANCHORS.some((pattern) => new RegExp(`^${pattern.source}$`, "i").test(line))) continue;
    const bullet = clipBullet(line.replace(LIST_MARKER, "").replace(NUMBERED, "").trim());
    if (!bullet) continue;
    if (current && current.bullets.length < SECTION_BULLET_MAX) current.bullets.push(bullet);
    else if (!current && intro.length < 6) intro.push(bullet);
  }

  // The opener is the document's headline: its tagline when one sits beside
  // the role title ("Launch Your Career in AI!" beside "AI Development
  // Internship" — the role itself names the post's Title), else the role or
  // first line, else the resolved title.
  let opener = opts.title;
  if (intro.length > 0) {
    const role = opts.roleTitle?.trim();
    const pool = role ? intro.filter((line) => line !== role) : intro;
    opener = pool[0] ?? intro[0];
  }

  const out: string[] = [];
  if (opener) out.push(`${OPENER_EMOJI} ${capitalize(opener)}`);

  let emojiIndex = 0;
  for (const section of sections) {
    if (!section.contact && section.bullets.length === 0) continue;
    const emoji = section.contact ? CONTACT_EMOJI : SECTION_EMOJI[emojiIndex++ % SECTION_EMOJI.length];
    out.push("");
    out.push(`${emoji} ${section.contact ? "Contact / Apply" : capitalize(section.heading)}:`);
    for (const bullet of section.bullets) {
      const t = bullet.trim();
      if (t) out.push(`• ${capitalize(t)}`);
    }
  }

  const contact = opts.contact ?? {};
  const extras: string[] = [];
  if (contact.phone) extras.push(`• ${contact.phoneLabel ?? "Phone"}: ${contact.phone}`);
  if (contact.email) extras.push(`• Email: ${contact.email}`);
  // A mailto: apply link adds nothing beside its Email bullet.
  if (contact.applyUrl && !(contact.email && /^mailto:/i.test(contact.applyUrl))) {
    extras.push(`• Apply: ${contact.applyUrl}`);
  }
  if (extras.length > 0 || contactLines.length > 0) {
    if (!sections.some((section) => section.contact)) {
      out.push("");
      out.push(`${CONTACT_EMOJI} Contact / Apply:`);
    }
    for (const extra of extras) if (!out.includes(extra)) out.push(extra);
    const digitsOf = (value: string) => value.replace(/\D/g, "");
    for (const line of contactLines) {
      const bare = line.replace(LIST_MARKER, "").trim();
      if (!bare) continue;
      const covered =
        (contact.phone && digitsOf(bare).includes(digitsOf(contact.phone))) ||
        (contact.email && bare.toLowerCase().includes(contact.email.toLowerCase())) ||
        (contact.applyUrl !== undefined && bare.includes(contact.applyUrl));
      if (covered) continue;
      const bullet = `• ${capitalize(bare)}`;
      if (!out.includes(bullet)) out.push(bullet);
    }
  }

  const body = out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  if (body.length <= DESCRIPTION_MAX) return body;
  const cut = body.slice(0, DESCRIPTION_MAX);
  const end = Math.max(cut.lastIndexOf("\n"), cut.lastIndexOf(". "));
  return (end > DESCRIPTION_MAX * 0.5 ? cut.slice(0, end) : cut).trimEnd();
}
