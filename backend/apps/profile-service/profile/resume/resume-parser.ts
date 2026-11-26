/**
 * Turns the plain text of a resume into the fields the profile setup asks for.
 *
 * This is a rule-based reader, not a guess at what the person meant: it only
 * returns what the text actually says, and leaves a field out when it cannot
 * find it. ProfileService writes only missing fields into the person's own
 * profile, then the web page shows what changed so it can be edited.
 *
 * It is a pure function (text in, object out) so every rule can be tested.
 */

export interface ParsedEducation {
  institution: string;
  level:
    'school' | 'higher_secondary' | 'diploma' | 'bachelor' | 'master' | 'phd';
  /** The degree as written, with its field when the resume gives one ("Bachelor of Technology – Information Technology"). */
  degree?: string;
  /** The field of study alone, when the degree line separates it. */
  field?: string;
  /** Where the institution is, when written on the entry ("Madurai, India"). */
  location?: string;
  startYear?: number;
  startMonth?: number;
  endYear?: number;
  endMonth?: number;
  grade?: string;
}

export interface ParsedExperience {
  organisation: string;
  title: string;
  /** Where the job was, when written on the entry ("Trichy, India", "Remote"). */
  location?: string;
  /** The entry's bullet points, as written. */
  highlights?: string[];
  startYear?: number;
  startMonth?: number;
  endYear?: number;
  endMonth?: number;
}

export interface ParsedResume {
  fullName?: string;
  email?: string;
  location?: string;
  about?: string;
  education: ParsedEducation[];
  experience: ParsedExperience[];
  skills: string[];
  languages: { name: string; level: string }[];
  linkedin?: string;
  portfolio?: string;
  /** Projects listed in their own section; the profile has no field for them. */
  projects?: ParsedProject[];
  /** Achievements, awards and leadership lines; the profile has no field for them. */
  achievements?: string[];
  /** Certifications listed in their own section. */
  certifications?: ParsedCertification[];
}

export interface ResumeLinks {
  linkedin?: string;
  portfolio?: string;
}

export interface ParsedProject {
  name: string;
  /** The line under the name ("Healthcare Technology Platform"). */
  subtitle?: string;
  /** The date or status as written ("2024", "In Progress"). */
  date?: string;
  description?: string;
}

export interface ParsedCertification {
  name: string;
  issuer?: string;
  year?: number;
}

/** Caps that mirror PROFILE_LIMITS, so a parsed resume is always saveable. */
export const RESUME_LIMITS = {
  ENTRIES_MAX: 10,
  SKILLS_MAX: 30,
  /** A resume may list more skills than a profile keeps; the profile sync applies SKILLS_MAX. */
  SKILLS_PARSED_MAX: 60,
  PROJECTS_MAX: 20,
  ACHIEVEMENTS_MAX: 20,
  CERTIFICATIONS_MAX: 20,
  SKILL_LENGTH_MAX: 50,
  LANGUAGES_MAX: 15,
  ABOUT_MAX: 3000,
  /** A summary pulled from a resume is short; anything longer is almost certainly other sections. */
  ABOUT_PARSED_MAX: 600,
  LOCATION_MAX: 150,
  DEGREE_MAX: 300,
  NAME_MAX: 200,
  YEAR_MIN: 1950,
  YEAR_MAX: 2100,
} as const;

type SectionKey =
  | 'header'
  | 'about'
  | 'education'
  | 'experience'
  | 'skills'
  | 'languages'
  | 'other';

const HEADINGS: { key: Exclude<SectionKey, 'header'>; pattern: RegExp }[] = [
  {
    key: 'about',
    pattern:
      /^(professional\s+|career\s+)?(summary|profile|about(\s+me)?|objective)$/i,
  },
  {
    key: 'education',
    pattern:
      /^(education(al)?(\s+(background|qualifications?|details))?|academics?(\s+(background|qualifications?))?|qualifications?)$/i,
  },
  {
    key: 'experience',
    // "PROFESSIONAL EXPERIENCE: MORE THAN 7 YEARS" and "EXPERIENCE SUMMARY"
    // are the same section as a bare "Experience"; the suffix is common on
    // senior resumes and the exact pattern above must not miss them.
    pattern:
      /^((work|professional|relevant|industry|employment)\s+)?(experience|history)(\s+(summary|overview|more\s+than\s+\d{1,2}\s*years?))?$|^employment$|^internships?$/i,
  },
  {
    key: 'skills',
    pattern: new RegExp(
      [
        // "Skills", "Key skills", "Software skills", "Lab skills", ...
        String.raw`^((key|core|technical|professional|it|software|computer|engineering|design|analysis|simulation|lab|laboratory|research|clinical|digital|creative)\s+)?skills?(\s*(&|and)\s*[a-z ]+)?$`,
        // "Proficiency", "Technical expertise", "Areas of expertise", "Core competencies"
        String.raw`^((technical|software|computer|key|core|professional|areas?\s+of)\s+)?(proficiency|expertise|competenc(y|ies))$`,
        // "Tools", "Technical tools", "Tools and technologies", "Software and tools"
        String.raw`^((technical|software|engineering|design|analysis|simulation|digital|lab|laboratory)\s+)?tools?(\s*(&|and)\s*[a-z ]+)?$`,
        // "Software", "Design software", "Engineering software"
        String.raw`^((design|engineering|analysis|simulation|drafting|computer|technical)\s+)?software$`,
        // "Equipment", "Instruments", "Lab equipment", "Equipment and instruments"
        String.raw`^((lab(oratory)?)\s+)?(equipment|instruments?)(\s*(&|and)\s*[a-z ]+)?$`,
        // "Lab techniques", "Laboratory techniques"
        String.raw`^lab(oratory)?\s+techniques?$`,
        // A "Programming languages" list holds skills, not spoken languages.
        String.raw`^programming\s+languages?$`,
      ].join('|'),
      'i',
    ),
  },
  {
    key: 'languages',
    pattern: /^(languages?(\s+known)?|spoken\s+languages?)$/i,
  },
  {
    key: 'other',
    pattern:
      /^(projects?|academic\s+projects?|certifications?|certificates?|achievements?|awards?|publications?|interests?|hobbies|references?|declaration|personal\s+(details|information)|extra[\s-]?curricular.*|volunteer.*|activities|courses?)$/i,
  },
];

const MONTHS = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
];

/** One date: an optional month name, then a four-digit year. */
const DATE = String.raw`(?:(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*[-.,/]*\s*)?((?:19|20)\d{2})`;
const PRESENT = String.raw`(present|current|currently|now|ongoing|till\s+date|to\s+date|date)`;
const RANGE = new RegExp(
  `${DATE}\\s*(?:-|\\u2013|\\u2014|to|until)\\s*(?:${PRESENT}|${DATE})`,
  'i',
);
const RANGE_GLOBAL = new RegExp(RANGE.source, 'gi');

const INDIAN_STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Delhi',
  'Jammu and Kashmir',
  'Puducherry',
  'Chandigarh',
  'Ladakh',
];

const SPOKEN_LANGUAGES = [
  'English',
  'Hindi',
  'Tamil',
  'Telugu',
  'Kannada',
  'Malayalam',
  'Marathi',
  'Bengali',
  'Gujarati',
  'Punjabi',
  'Urdu',
  'Odia',
  'Assamese',
  'Sanskrit',
  'Konkani',
  'Nepali',
  'French',
  'German',
  'Spanish',
  'Japanese',
  'Mandarin',
  'Chinese',
  'Arabic',
  'Russian',
  'Portuguese',
  'Italian',
  'Korean',
];

const INSTITUTION_WORDS =
  /\b(university|institute|institution|college|school|academy|polytechnic|vidyalaya|vidyalayam|matriculation|iit|nit|iiit|iisc|bits|campus)\b/i;

const JOB_WORDS =
  /\b(engineer|developer|intern|internship|manager|analyst|designer|lead|consultant|scientist|researcher|professor|lecturer|associate|specialist|architect|director|officer|executive|trainee|assistant|administrator|coordinator|head|founder|co-?founder|technician|programmer|tester|devops|sde|ceo|cto|teacher|trainer|mentor|freelancer|freelance)\b/i;

/** Degree keyword -> the level the database knows. */
const DEGREES: { pattern: RegExp; level: ParsedEducation['level'] }[] = [
  { pattern: /\b(ph\.?\s?d|doctorate|doctor of philosophy)\b/i, level: 'phd' },
  {
    pattern:
      /\b(m\.?\s?tech|m\.?\s?e\b|m\.?\s?sc|m\.?\s?c\.?\s?a|m\.?\s?b\.?\s?a|m\.?\s?com|m\.?\s?a\b|m\.?\s?s\b|m\.?\s?phil|master'?s?|post\s?graduat\w*|pgdm|pg\s?diploma)/i,
    level: 'master',
  },
  {
    pattern:
      /\b(b\.?\s?tech|b\.?\s?e\b|b\.?\s?sc|b\.?\s?c\.?\s?a|b\.?\s?b\.?\s?a|b\.?\s?com|b\.?\s?a\b|b\.?\s?arch|b\.?\s?des|b\.?\s?pharm|bachelor'?s?|under\s?graduat\w*|b\.?\s?s\b)/i,
    level: 'bachelor',
  },
  { pattern: /\b(diploma|polytechnic)\b/i, level: 'diploma' },
  {
    pattern:
      /\b(higher secondary|hsc|12th|xii|plus two|\+2|intermediate|senior secondary|pre-?university|puc)\b/i,
    level: 'higher_secondary',
  },
  {
    pattern:
      /\b(sslc|ssc|10th|class x\b|matriculation|secondary school|high school|cbse|icse)\b/i,
    level: 'school',
  },
];

const SPOKEN_LEVELS: { pattern: RegExp; level: string }[] = [
  { pattern: /native|mother\s*tongue|bilingual/i, level: 'Native' },
  {
    pattern: /fluent|proficient|professional|advanced|full\s+working/i,
    level: 'Fluent',
  },
  {
    pattern: /conversational|intermediate|working|good/i,
    level: 'Conversational',
  },
  { pattern: /basic|beginner|elementary|limited|read|write/i, level: 'Basic' },
];

/* ------------------------------ small helpers ---------------------------- */

const collapse = (value: string) => value.replace(/\s+/g, ' ').trim();

/** Bullets and decoration at the start of a line (PDFs also use font glyphs). */
const stripBullet = (line: string) =>
  line.replace(/^[\s•●▪◦‣⁃*>\-–—~+\uE000-\uF8FF]+/, '').trim();

/** True when the line carries a bullet or glyph of its own. */
const hasBullet = (line: string): boolean => stripBullet(line) !== line.trim();

const monthNumber = (name?: string): number | undefined => {
  if (!name) return undefined;
  const index = MONTHS.indexOf(name.slice(0, 3).toLowerCase());
  return index === -1 ? undefined : index + 1;
};

const validYear = (year?: number): number | undefined =>
  year !== undefined &&
  year >= RESUME_LIMITS.YEAR_MIN &&
  year <= RESUME_LIMITS.YEAR_MAX
    ? year
    : undefined;

interface DateRange {
  startYear?: number;
  startMonth?: number;
  endYear?: number;
  endMonth?: number;
}

/** The first "Aug 2018 - May 2022" / "2018 - Present" in the text. */
function findRange(text: string): DateRange {
  const match = RANGE.exec(text);
  if (!match) return {};

  const [, month1, year1, present, month2, year2] = match;
  const startYear = validYear(Number(year1));
  if (startYear === undefined) return {};

  const range: DateRange = { startYear };
  const startMonth = monthNumber(month1);
  if (startMonth) range.startMonth = startMonth;

  if (!present && year2) {
    const endYear = validYear(Number(year2));
    if (endYear !== undefined) {
      range.endYear = endYear;
      const endMonth = monthNumber(month2);
      if (endMonth) range.endMonth = endMonth;
    }
  }

  // Never hand back a range the database would refuse.
  if (
    range.endYear !== undefined &&
    range.endYear * 12 + (range.endMonth ?? 12) <
      range.startYear! * 12 + (range.startMonth ?? 1)
  ) {
    return { startYear: range.startYear, startMonth: range.startMonth };
  }
  return range;
}

const stripRange = (text: string) => text.replace(RANGE_GLOBAL, ' ');

/* ------------------------------ section split ---------------------------- */

/** A short, all-capitals line with no sentence punctuation reads as a heading. */
function looksLikeUnknownHeading(line: string): boolean {
  const cleaned = line
    .replace(/[:—–|_#*=•]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length < 3 || cleaned.length > 40) return false;
  if (/\d|[.,;@]/.test(cleaned)) return false;
  const words = cleaned.split(' ').filter(Boolean);
  // A single capitalised token is usually a skill ("AUTOCAD", "GC-MS"),
  // never a section heading; real headings say what the section is.
  if (words.length < 2 || words.length > 5) return false;
  return /[A-Z]/.test(cleaned) && cleaned === cleaned.toUpperCase();
}

/**
 * Words a real section heading is allowed to use. A line made only of these
 * words (plus "and"/"of" connectors) is a heading; a line with any other word
 * is content. This is what lets "TECHNICAL AND SOFTWARE SKILLS" and
 * "WORK EXPERIENCE & INTERNSHIPS" split correctly without treating a job
 * title or a company name in capitals as the next section.
 */
const HEADING_WORDS = new Set([
  'summary',
  'profile',
  'about',
  'me',
  'objective',
  'career',
  'education',
  'educational',
  'academic',
  'academics',
  'qualification',
  'qualifications',
  'background',
  'details',
  'detail',
  'training',
  'work',
  'experience',
  'history',
  'employment',
  'internship',
  'internships',
  'job',
  'jobs',
  'professional',
  'relevant',
  'industry',
  'skills',
  'skill',
  'technical',
  'soft',
  'software',
  'computer',
  'programming',
  'core',
  'key',
  'competencies',
  'competency',
  'expertise',
  'proficiency',
  'proficiencies',
  'areas',
  'area',
  'tools',
  'tool',
  'technologies',
  'technology',
  'equipment',
  'instruments',
  'instrument',
  'lab',
  'laboratory',
  'techniques',
  'technique',
  'analysis',
  'simulation',
  'design',
  'engineering',
  'drafting',
  'digital',
  'clinical',
  'research',
  'creative',
  'languages',
  'language',
  'known',
  'spoken',
  'projects',
  'project',
  'certifications',
  'certification',
  'certificates',
  'certificate',
  'achievements',
  'achievement',
  'awards',
  'award',
  'publications',
  'publication',
  'interests',
  'interest',
  'hobbies',
  'hobby',
  'references',
  'reference',
  'declaration',
  'personal',
  'information',
  'extracurricular',
  'curricular',
  'volunteer',
  'volunteering',
  'activities',
  'activity',
  'courses',
  'course',
  'coursework',
  'workshops',
  'workshop',
  'positions',
  'position',
  'responsibility',
  'responsibilities',
  'memberships',
  'membership',
  'strengths',
  'strength',
  'secondary',
  'higher',
  'senior',
  'primary',
  'school',
  'schooling',
  'matriculation',
  'board',
  'examination',
  'examinations',
  'level',
  'levels',
  'and',
  'or',
  'the',
  'in',
  'of',
]);

/** A compound heading the exact patterns above did not name, e.g. "TECHNICAL AND SOFTWARE SKILLS". */
function headingKeyFromWords(
  cleaned: string,
): Exclude<SectionKey, 'header'> | null {
  // A heading is not a sentence or a dated line.
  if (/[.,;@\d]/.test(cleaned)) return null;
  const words = cleaned
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(Boolean);
  if (words.length === 0 || words.length > 6) return null;
  if (!words.every((word) => HEADING_WORDS.has(word))) return null;

  const has = (...needles: string[]) =>
    needles.some((word) => words.includes(word));
  // "PROGRAMMING LANGUAGES" is caught by the exact skills pattern first.
  if (has('languages', 'language')) return 'languages';
  if (
    has(
      'education',
      'educational',
      'academic',
      'academics',
      'qualification',
      'qualifications',
      'school',
      'schooling',
      'matriculation',
    )
  )
    return 'education';
  if (has('experience', 'employment', 'internship', 'internships', 'history'))
    return 'experience';
  if (
    has(
      'skills',
      'skill',
      'expertise',
      'competencies',
      'competency',
      'proficiency',
      'proficiencies',
      'tools',
      'tool',
      'technologies',
      'technology',
      'equipment',
      'instruments',
      'instrument',
      'techniques',
      'technique',
      'software',
    )
  )
    return 'skills';
  if (
    has(
      'projects',
      'project',
      'certifications',
      'certification',
      'certificates',
      'certificate',
      'achievements',
      'achievement',
      'awards',
      'award',
      'publications',
      'publication',
      'interests',
      'interest',
      'hobbies',
      'hobby',
      'references',
      'reference',
      'declaration',
      'extracurricular',
      'volunteer',
      'volunteering',
      'activities',
      'activity',
      'courses',
      'course',
      'coursework',
      'workshops',
      'workshop',
      'positions',
      'position',
      'responsibility',
      'responsibilities',
      'memberships',
      'membership',
      'strengths',
      'strength',
    )
  )
    return 'other';
  return null;
}

function headingKey(line: string): Exclude<SectionKey, 'header'> | null {
  const cleaned = line
    .replace(/[:—–|_#*=•]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || cleaned.length > 60) return null;
  // "Job Responsibilities:" labels a part of the entry it follows; treating
  // it as a section heading would end the experience section after the first
  // job and every later job would be lost.
  if (
    /^(?:job\s+|key\s+)?(roles?\s+and\s+)?responsibilities?$/i.test(cleaned)
  ) {
    return null;
  }
  for (const { key, pattern } of HEADINGS) {
    if (pattern.test(cleaned)) return key;
  }
  return headingKeyFromWords(cleaned);
}

/** A heading glued to the end of the previous line by PDF extraction. */
function splitTrailingHeading(
  line: string,
): { content: string; heading: string } | null {
  // The words must be separated by at least one space: allowing "\s*" here
  // would let the engine repartition an ALL-CAPS run ("VENKATADRI
  // INSTRUMENTATION ... SUPPLY") in exponentially many ways whenever the
  // match ultimately fails, hanging the parser on ordinary resumes.
  const match =
    /^(.*[.!?])\s+([A-Z][A-Z0-9&/'-]*(?:\s+[A-Z][A-Z0-9&/'-]*)+):?$/.exec(
      line.trim(),
    );
  if (!match) return null;
  const heading = match[2].trim();
  if (!headingKey(heading)) return null;
  return { content: collapse(match[1]), heading };
}

function splitSections(lines: string[]): Record<SectionKey, string[]> {
  const sections: Record<SectionKey, string[]> = {
    header: [],
    about: [],
    education: [],
    experience: [],
    skills: [],
    languages: [],
    other: [],
  };
  let current: SectionKey = 'header';
  for (const line of lines) {
    // A run of underscores or dashes is a heading underline, not content: it
    // would otherwise open the summary and end up glued to the first title
    // the experience parser reads ("______ Freelance Software Engineer").
    // Whitespace-only lines pass through - the block grouping needs them.
    const trimmed = line.trim();
    if (trimmed && !/[A-Za-z0-9]/.test(trimmed) && trimmed.length >= 3) {
      continue;
    }
    // PDF extraction sometimes joins a heading onto the sentence before it
    // ("... MS WORD. TECHNICAL AND SOFTWARE SKILLS:"). The sentence stays in
    // the current section and the heading starts the next one.
    const trailing = splitTrailingHeading(line);
    if (trailing) {
      sections[current].push(trailing.content);
      current = headingKey(trailing.heading)!;
      continue;
    }
    const key = headingKey(line.trim());
    if (key) {
      current = key;
      continue;
    }
    // Inside "About", a heading we do not know ("PROJECTS & ACHIEVEMENTS",
    // "TECHNICAL TOOLS") still ends the summary. Without this the summary
    // runs on and swallows every section after it.
    if (current === 'about' && looksLikeUnknownHeading(line.trim())) {
      current = 'other';
      continue;
    }
    // Education is the other place a missed heading is destructive: an
    // unknown all-caps title would otherwise leave its content (and every
    // later section) inside the education entries. Never break on a school
    // or degree line, which legitimately appears in capitals.
    if (
      current === 'education' &&
      looksLikeUnknownHeading(line.trim()) &&
      !INSTITUTION_WORDS.test(line) &&
      degreeLevel(line) === undefined &&
      !RANGE.test(line)
    ) {
      current = 'other';
      continue;
    }
    sections[current].push(line);
  }
  // Superscript ordinals arrive on their own line ("12" / "th"). Rejoining
  // them here means every later stage - block grouping and entry parsing -
  // sees "12th" as the one word it is.
  for (const section of Object.values(sections)) {
    for (let i = section.length - 1; i > 0; i -= 1) {
      const tail = section[i].trim();
      if (!/^(?:st|nd|rd|th)\.?$/i.test(tail)) continue;
      section[i - 1] = /\d$/.test(section[i - 1].trim())
        ? `${section[i - 1]}${tail}`
        : `${section[i - 1]} ${tail}`;
      section.splice(i, 1);
    }
  }
  return sections;
}

/** "1. B.E ...", "2) HSC ...": a numbered list is one entry per number. */
const NUMBERED_ITEM = /^\s*\d{1,2}\s*[.)]\s+(?=\S)/;

/** Groups a section into entries: blank lines, a new number, a new degree, or a second date range. */
function toBlocks(lines: string[]): string[][] {
  const blocks: string[][] = [];
  let block: string[] = [];
  let hasRange = false;
  let hasDegree = false;

  const flush = () => {
    if (block.some((line) => line.trim())) blocks.push(block);
    block = [];
    hasRange = false;
    hasDegree = false;
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      flush();
      continue;
    }
    // The bullet glyph (U+F0D8 on many Windows PDFs) is not whitespace, so
    // " 2011: 12th" does not begin with a digit until it is stripped -
    // the decisions below read the text, while the block keeps the raw line
    // so the experience parser can still see which lines are bullets.
    const content = stripBullet(line);
    const lineHasRange = RANGE.test(content);
    const lineHasDegree = degreeLevel(content) !== undefined;
    // A degree line only starts the next entry when it reads like one: a
    // number or date prefix, or a full line of its own. "Kalpakkam, CBSE
    // board." is the tail of the school entry above it, not an entry.
    const startsEntry =
      NUMBERED_ITEM.test(content) ||
      /^\d{2,4}\s*[:.)-]/.test(content) ||
      content.split(/\s+/).length >= 7;
    // Numbered resumes have no blank lines and often no date ranges, so the
    // number itself has to start the next entry. A second degree also starts
    // one (a school entry after a degree entry).
    // A line that opens with its own year label ("2015: B.E ...", "2011: 12th")
    // is a new entry without exception - a date line ("2011 - 2015") never
    // matches it, because the label must be a colon or a full stop.
    const startsYearLabel = /^\d{4}\s*[:.]/.test(content);
    if (
      ((NUMBERED_ITEM.test(content) || startsYearLabel) && block.length > 0) ||
      (lineHasDegree && hasDegree && startsEntry) ||
      (lineHasRange && hasRange)
    ) {
      flush();
    }
    block.push(line);
    if (lineHasRange) hasRange = true;
    if (lineHasDegree) hasDegree = true;
  }
  flush();
  return blocks;
}

/* --------------------------------- fields ------------------------------- */

/**
 * Splits a skill list on its separators, but never inside parentheses:
 * "AWS (EC2, S3, IAM), Docker" is three skills, not five. Text with
 * unbalanced parentheses falls back to splitting everywhere, so one stray
 * bracket can never swallow the rest of the line.
 */
function splitSkillParts(text: string): string[] {
  const balanced =
    (text.match(/\(/g) ?? []).length === (text.match(/\)/g) ?? []).length;
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const char of text) {
    if (char === '(' && balanced) depth += 1;
    else if (char === ')' && balanced) depth = Math.max(0, depth - 1);
    if (depth === 0 && /[,;|•·●]/.test(char)) {
      parts.push(current);
      current = '';
      continue;
    }
    current += char;
  }
  parts.push(current);
  return parts;
}

function parseSkills(lines: string[]): string[] {
  const seen = new Set<string>();
  const skills: string[] = [];

  // A PDF wraps lines at the page width, so one bullet can arrive as two
  // lines ("... Self-Service Reports, Data" / "Storytelling, Dashboard ...").
  // A line without its own bullet continues the line before it when that line
  // is clearly unfinished: it is a bullet (bullets hold exactly one item) or
  // it ends on a comma, ";" or "and". A plain one-skill-per-line list without
  // bullets therefore stays one skill per line.
  const labelHead = /^[A-Za-z][A-Za-z &/+.-]{1,30}:\s*\S/;
  const hanging = (item: string) => /[,;:]$|&$|\band$/i.test(item.trim());
  const items: { text: string; bulleted: boolean }[] = [];
  for (const raw of lines) {
    const line = collapse(raw);
    if (!line) continue;
    const stripped = stripBullet(line);
    const bulleted = hasBullet(line);
    const ownHeading =
      bulleted || NUMBERED_ITEM.test(line) || labelHead.test(stripped);
    const prev = items[items.length - 1];
    const continues =
      prev !== undefined &&
      !ownHeading &&
      !labelHead.test(stripped) &&
      (prev.bulleted || hanging(prev.text));
    if (continues) prev.text = `${prev.text} ${line}`;
    else items.push({ text: line, bulleted });
  }

  // When bullets are in use, a long line without one is narrative prose
  // ("Construction, installation, testing and commissioning of ..."), not a
  // skill - splitting it would leave fragments like "Construction" behind.
  // A long unbulleted line that ends in a full stop reads as a sentence
  // ("Installation, calibration and loop checking of all field
  // instruments."). A bullet is a list entry by definition and may end in a
  // full stop ("... Programming (OOP).") - never dropping it is what keeps
  // whole bullet lists from vanishing.
  const sectionUsesBullets = items.some((item) => item.bulleted);

  for (const item of items) {
    let line = stripBullet(item.text);
    if (!line) continue;
    const words = line.split(/\s+/).length;
    if (
      (sectionUsesBullets && !item.bulleted && words >= 10) ||
      (!item.bulleted && words >= 9 && /\.\s*$/.test(line))
    ) {
      continue;
    }
    // "Programming: Python, Java" -> keep what follows the label.
    const label = /^[A-Za-z][A-Za-z &/+.-]{1,30}:\s*(.+)$/.exec(line);
    if (label) line = label[1];

    const parts = splitSkillParts(line);
    // In a bulleted section a five-word phrase anywhere makes the whole line
    // prose: a skill bullet never holds one ("Installation, calibration and
    // loop checking of all field instruments."), and keeping the short parts
    // would leave fragments like "Installation" behind. A plain line in a
    // section without bullets is a list and only loses its own long parts.
    if (
      parts.length > 1 &&
      sectionUsesBullets &&
      parts.some((part) => collapse(stripBullet(part)).split(/\s+/).length >= 5)
    ) {
      continue;
    }
    for (const part of parts.flatMap(splitCombinedSkill)) {
      // A list ends its last item with a full stop; that punctuation is not
      // part of the skill ("SQLAlchemy." -> "SQLAlchemy").
      const skill = normaliseSkillName(collapse(stripBullet(part)).replace(/\.$/, ''));
      if (!skill || skill.length > RESUME_LIMITS.SKILL_LENGTH_MAX) continue;
      if (skill.split(' ').length > 5) continue;
      if (/^[\d\W]+$/.test(skill)) continue;
      const key = skill.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      skills.push(skill);
      if (skills.length >= RESUME_LIMITS.SKILLS_PARSED_MAX) return skills;
    }
  }
  return skills;
}

/**
 * "Bootstrap/Tailwind CSS" and "MySQL and Mongo DB" are two skills each. Only
 * names split: both sides start with a capital and are short, and a slash is
 * split only between words of three letters or more, so "CI/CD", "TCP/IP"
 * and "PL/SQL" stay whole.
 */
function splitCombinedSkill(part: string): string[] {
  const text = collapse(stripBullet(part));
  const isName = (side: string) => /^[A-Z]/.test(side) && side.split(' ').length <= 3;
  const slash = text.split('/');
  if (slash.length === 2 && slash.every((side) => side.trim().length >= 3 && isName(side.trim()))) {
    return slash.map((side) => side.trim());
  }
  const and = text.split(/\s+(?:and|&)\s+/);
  if (and.length === 2 && and.every((side) => isName(side.trim()) && side.trim().split(' ').length <= 2)) {
    return and.map((side) => side.trim());
  }
  return [part];
}

/** Spacing variants of well-known product names, written as the product writes them. */
const SKILL_SPELLINGS: Readonly<Record<string, string>> = {
  'mongo db': 'MongoDB',
  'my sql': 'MySQL',
  'postgre sql': 'PostgreSQL',
  'git hub': 'GitHub',
};

function normaliseSkillName(skill: string): string {
  return SKILL_SPELLINGS[skill.toLowerCase()] ?? skill;
}

function parseLanguages(lines: string[]): { name: string; level: string }[] {
  const found: { name: string; level: string }[] = [];
  const seen = new Set<string>();

  for (const raw of lines) {
    for (const part of stripBullet(raw).split(/[,;|•·]+/)) {
      const name = SPOKEN_LANGUAGES.find((language) =>
        new RegExp(`\\b${language}\\b`, 'i').test(part),
      );
      if (!name || seen.has(name)) continue;
      seen.add(name);
      const level =
        SPOKEN_LEVELS.find(({ pattern }) => pattern.test(part))?.level ??
        'Conversational';
      found.push({ name, level });
      if (found.length >= RESUME_LIMITS.LANGUAGES_MAX) return found;
    }
  }
  return found;
}

function parseGrade(text: string): string | undefined {
  const cgpa =
    /(?:cgpa|gpa)\s*(?:of|is)?\s*[:-]?\s*(\d{1,2}(?:\.\d{1,2})?)(?:\s*\/\s*(?:10|4))?/i.exec(
      text,
    );
  if (cgpa) return `${cgpa[1]} CGPA`;
  const reverse = /(\d{1,2}(?:\.\d{1,2})?)\s*(?:\/\s*10\s*)?cgpa/i.exec(text);
  if (reverse) return `${reverse[1]} CGPA`;
  const percent = /(\d{2,3}(?:\.\d{1,2})?)\s*%/.exec(text);
  if (percent && Number(percent[1]) <= 100) return `${percent[1]}%`;
  return undefined;
}

function degreeLevel(text: string): ParsedEducation['level'] | undefined {
  return DEGREES.find(({ pattern }) => pattern.test(text))?.level;
}

function parseEducation(lines: string[]): ParsedEducation[] {
  const entries: ParsedEducation[] = [];

  /** A sentence or a work line is never an institution name. */
  const looksLikeProse = (segment: string) =>
    /\b(?:knowledge|worked|working|responsible|handled|basic|ability)\b/i.test(
      segment,
    ) || /[.!?]\s+\S/.test(segment);

  for (const block of toBlocks(lines)) {
    const text = block.join(' ');
    const dates = findRange(text);

    // Work segment by segment, because one line often holds both:
    // "B.Tech, Computer Science - IIT Madras". (A split superscript ordinal
    // was already rejoined in splitSections.)
    const segments = block
      .flatMap((line) =>
        stripRange(stripBullet(line.replace(NUMBERED_ITEM, ''))).split(
          /\s[|–—-]\s|,\s*(?=[A-Z0-9])|\s\|\s/,
        ),
      )
      .map((segment) =>
        collapse(segment)
          .replace(/^[,;-]+|[,;-]+$/g, '')
          // "2015: B.E ..." - the year is a label here, not part of the degree.
          .replace(/^\d{4}\s*[:.]\s*/, ''),
      )
      .filter(Boolean);

    const institutionLine =
      segments.find((s) => INSTITUTION_WORDS.test(s) && !degreeLevel(s)) ??
      segments.find((s) => INSTITUTION_WORDS.test(s));
    // The institution line can itself carry the degree ("12th Standard ...
    // Vidyalaya No-1 School"); keeping it here gives school entries a real
    // degree and level instead of the "CBSE board." tail below them.
    const degreeSegments = segments.filter((s) => degreeLevel(s));
    const degreeText = degreeSegments[0];
    const level =
      degreeLevel(degreeText ?? '') ??
      degreeLevel(institutionLine ?? '') ??
      degreeLevel(text);

    // An entry needs an institution and a level, exactly as the API does.
    // The fallback is deliberately strict: when no school word is present,
    // only a short, non-sentence segment may become the institution, so a
    // stray skills or work line never lands in education.
    const institution =
      institutionLine ??
      segments.find(
        (s) =>
          !degreeLevel(s) &&
          !/(cgpa|gpa|%)/i.test(s) &&
          !/^\d/.test(s) &&
          s.split(' ').length <= 10 &&
          !looksLikeProse(s),
      );
    if (!institution || !level) continue;

    // "12th Standard with percentage of 61.4% from Kendriya Vidyalaya No-1
    // School": the school name is what follows the last " from ".
    const fromIndex = institution.lastIndexOf(' from ');
    const fromCut =
      fromIndex >= 0 ? institution.slice(fromIndex + 6).trim() : institution;
    const name =
      fromCut && fromCut.split(' ').length <= 12 ? fromCut : institution;

    const entry: ParsedEducation = {
      institution: collapse(name).slice(0, 200),
      level,
    };
    if (degreeText) {
      // The degree is what the line names, not the grade or school around it:
      // "B.E in Electronics and Instrumentation with CGPA of 6.98 ... from ..."
      // stops at " with ", and the school line that carries the degree
      // ("12th Standard ... School") is the institution, not more degree text.
      const detail: string[] = [];
      for (const segment of degreeSegments) {
        if (detail.length >= 2) break;
        if (detail.length > 0 && INSTITUTION_WORDS.test(segment)) break;
        // A wrapped line carries the school's name itself
        // ("B.E in Electrical Engineering from Example Institute ..."):
        // the degree is what precedes it.
        detail.push(
          collapse(
            segment.split(/\s+with\s+/i)[0].split(/\s+from\s+/i)[0],
          ).replace(/\.$/, ''),
        );
      }
      entry.degree = detail.join(', ').slice(0, RESUME_LIMITS.DEGREE_MAX);
    }
    const grade = parseGrade(text);
    if (grade) entry.grade = grade;
    Object.assign(entry, dates);
    entries.push(entry);
    if (entries.length >= RESUME_LIMITS.ENTRIES_MAX) break;
  }
  return entries;
}

/** One experience line with its number, bullets, decoration and dates removed. */
function cleanEntryLine(line: string): string {
  const cleaned = collapse(
    stripRange(stripBullet(line)).replace(NUMBERED_ITEM, ''),
  );
  return cleaned
    .replace(/^[,;|-]+|[,;|-]+$/g, '')
    .replace(/\b(?:from|since|during|between)\s*[.,;]?\s*$/i, '')
    .trim();
}

/** "Software Engineer at Acme", "Acme | Engineer", "Worked at Acme as Engineer". */
/**
 * A title often carries a date bracket the range reader already consumed
 * ("Instrumentation Supervisor. (April-2018 to June-2019)") or an empty one
 * ("Application Engineer. ( )"). The bracket names no part of the role, so it
 * and the punctuation left in front of it are dropped; a bracket that names
 * part of the role ("Engineer (L2)") holds no year and stays.
 */
function stripRoleParen(text: string): string {
  const cleaned = collapse(
    text
      .replace(/\([^)]*$/, '') // unclosed bracket, runs to the end of the line
      .replace(/\(\s*\)/g, '') // empty bracket
      .replace(/\((?=[^)]*(?:19|20)\d{2})[^)]*\)/g, ''), // date bracket
  ).replace(/[\s.,;:]+$/, '');
  return cleaned || collapse(text);
}

/** "Nov 2025", "2018 - 2022", "Present" - a date where an employer could sit. */
function isDatePart(part: string): boolean {
  return (
    RANGE.test(part) ||
    /^(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+)?(?:19|20)\d{2}$/i.test(
      part,
    ) ||
    /^(?:present|current|currently|now|ongoing|till\s+date|to\s+date)\b/i.test(
      part,
    )
  );
}

/** "Bangalore, India" / "Tamil Nadu" - a place, not the employer. */
function isLocationPart(part: string, next?: string): boolean {
  const name = part.toLowerCase();
  if (
    COUNTRY_TAIL.has(name) ||
    INDIAN_STATES.some((state) => state.toLowerCase() === name)
  ) {
    return true;
  }
  // "Bangalore" before "India" is one location written across two parts.
  return next !== undefined && COUNTRY_TAIL.has(next.toLowerCase());
}

/**
 * The employer among split parts: never the title, never a date, never the
 * location ("Title | Bangalore, India | Nov 2025" holds no employer at all).
 */
function pickOrganisation(
  parts: string[],
  titleIndex: number,
): string | undefined {
  for (let i = 0; i < parts.length; i += 1) {
    if (i === titleIndex || isDatePart(parts[i])) continue;
    const next = i + 1 < parts.length ? parts[i + 1] : undefined;
    if (isLocationPart(parts[i], next)) continue;
    return parts[i];
  }
  return undefined;
}

/** The employer from a line that is not a "Title at Org" sentence. */
function fallbackOrganisation(line: string): string | undefined {
  if (isDatePart(line)) return undefined;
  const parts = line
    .replace(NUMBERED_ITEM, '')
    .split(/\s+(?:at|@)\s+|\s[|–—-]\s|,\s+/i)
    .map((part) => collapse(part))
    .filter(Boolean);
  if (parts.length === 0) return undefined;
  if (parts.length < 2) return isLocationPart(line) ? undefined : parts[0];
  return pickOrganisation(parts, -1);
}

/**
 * Trims a narration sentence that a joined line glued onto the employer:
 * "Example Systems Maintains infrastructure for the billing platform." ->
 * "Example Systems". A company name never continues with one of these verbs,
 * and companies whose names do contain them ("Maintains Media"?) are rare
 * enough that the join fallback only ever runs when the per-line split
 * missed.
 */
function cutNarration(organisation: string): string {
  const cut =
    /\s+(?:maintains?|responsible\b|supervis\w*|ensures?|assists?|oversees?|overseeing|leads?|develops?|developing|work\w*|handled?|handling|supports?|coordinat\w*|manages?|operat\w*)\b/.exec(
      organisation,
    );
  if (!cut) return organisation;
  return collapse(organisation.slice(0, cut.index)).replace(/[.,;]+$/, '');
}

/**
 * The title alone: no pipe tail ("Freelance Software Engineer | Bangalore,
 * India | Nov 2025") and no date fragment ("Oct 2025 Junior Business Data
 * Analyst" when "Nov 2024 - Oct 2025" was split in half).
 */
function stripTitleTail(text: string): string {
  const month = String.raw`(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+)?`;
  let cut = text.split(/\s+\|\s+/)[0];
  // Leading date tokens left by a split range: "PRESENT Data Analyst",
  // "Oct 2025 Junior Business Data Analyst". A title never begins with one.
  for (;;) {
    const stripped = cut.replace(
      new RegExp(
        `^(?:(?:present|now|current(?:ly)?)|${month}(?:19|20)\\d{2})\\s+`,
        'i',
      ),
      '',
    );
    if (stripped === cut) break;
    cut = stripped;
  }
  return (
    collapse(
      cut
        .replace(new RegExp(`\\s+${month}(?:19|20)\\d{2}$`, 'i'), '')
        .replace(/\s+(?:present|current(?:ly)?)$/i, ''),
    ) || text
  );
}

function splitTitleAndOrganisation(line: string): {
  title?: string;
  organisation?: string;
} {
  // Numbered "Worked at"-style lines ("2. Worked at ...") are ordinary
  // entries; the leading index is a part of the enumeration, not of the
  // sentence.
  const cleaned = line.replace(NUMBERED_ITEM, '');
  const worked =
    /^(?:(?:presently|currently|recently)\s+)?(?:worked|working|interned|interning|served|serving|employed|joined)\b(.*)$/i.exec(
      cleaned,
    );
  if (worked) {
    const rest = collapse(worked[1]);
    const asMatch = /^(.*?)\s+(?:as|in\s+the\s+role\s+of)\s+(.+)$/i.exec(rest);
    if (asMatch) {
      // The role stops where the staffing arrangement or the project starts:
      // "... as an ECIL Consultant Engineer through T&M Services ...", an
      // "Engineer ... in ONGC PROJECT".
      const role = collapse(asMatch[2])
        .split(/\s+(?:from|since|during|between|through|via|by)\s+|,\s*/i)[0]
        .replace(
          /\s+in\s+[A-Z0-9][\w\s.&'-]*\b(?:project|programme|program)\b.*$/i,
          '',
        )
        .replace(/^(?:an?|the)\s+/i, '')
        .replace(/[.,;]+$/, '');
      const at = /^(?:at|with|in|for)\s+(.+)$/i.exec(collapse(asMatch[1]));
      // "Acme Labs, Chennai" names the employer and the city; keep the
      // employer. A quoted employer keeps its internal commas - the quotes
      // are the resume's own separator around the full name.
      let organisation = '';
      if (at) {
        const quoted = /^["“‘'’]([^"”‘'’]+)/.exec(at[1]);
        organisation = quoted
          ? collapse(quoted[1])
          : collapse(at[1].split(/\s*,\s*/)[0]);
      }
      if (role && organisation) return { title: role, organisation };
    }
  }

  const parts = line
    .replace(NUMBERED_ITEM, '')
    .split(/\s+(?:at|@)\s+|\s[|–—-]\s|,\s+/i)
    .map((part) => collapse(part))
    .filter(Boolean);
  if (parts.length < 2) return {};

  const titleIndex = parts.findIndex((part) => JOB_WORDS.test(part));
  if (titleIndex === -1) return {};
  // The organisation may be missing entirely ("Freelance Software Engineer |
  // Bangalore, India | Nov 2025 - Present"); the title alone is still useful
  // and the caller looks for the employer on the lines below.
  return {
    title: parts[titleIndex],
    organisation: pickOrganisation(parts, titleIndex),
  };
}

/** Where a "City, Country" tail ends; the employer name never includes it. */
const COUNTRY_TAIL = new Set([
  'india',
  'usa',
  'us',
  'uk',
  'united states',
  'united kingdom',
  'uae',
  'singapore',
  'malaysia',
  'canada',
  'australia',
  'germany',
  'sri lanka',
  'bangladesh',
  'nepal',
  'qatar',
  'saudi arabia',
  'oman',
  'kuwait',
  'bahrain',
  'philippines',
  'new zealand',
  'ireland',
  'netherlands',
  'france',
  'japan',
  'china',
]);

/** Company suffixes that must never be dropped as if they were a city. */
const NOT_A_CITY = new Set([
  'inc',
  'ltd',
  'llc',
  'llp',
  'gmbh',
  'corp',
  'co',
  'plc',
  'pvt',
  'pte',
  'srl',
  'bv',
  'ag',
  'sa',
  'private',
  'limited',
]);

/**
 * "LITEHIRES GLOBAL PRIVATE LIMITED | Bangalore, India" -> the employer alone.
 * Resumes write the employer and its place on one line, split by a pipe or a
 * comma; only the place is dropped, never a suffix of the company's own name.
 */
function stripEmployerLocation(text: string): string {
  const segments = collapse(text.split('|')[0])
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  const last = segments[segments.length - 1]?.toLowerCase() ?? '';
  if (segments.length >= 2 && COUNTRY_TAIL.has(last)) {
    segments.pop();
    // A country is only written after a city ("Chennai, India"), so the
    // segment before it is the city - unless it reads like a company suffix.
    const before = segments[segments.length - 1]?.toLowerCase() ?? '';
    if (segments.length >= 2 && !NOT_A_CITY.has(before)) segments.pop();
  }
  return collapse(segments.join(', '));
}

function parseExperience(lines: string[]): ParsedExperience[] {
  const entries: ParsedExperience[] = [];

  for (const block of toBlocks(lines)) {
    const text = block.join(' ');
    const dates = findRange(text);

    // The header is the block's opening run of lines; the first bullet ends
    // it. A block that opens with bullets (a wrapped responsibility list)
    // has no header at all and never becomes an entry - otherwise a job
    // title mentioned inside a bullet ("... using ERT Tester ...") would be
    // mistaken for one.
    const heading: string[] = [];
    const opening: string[] = [];
    for (const raw of block) {
      if (hasBullet(raw)) break;
      const clean = cleanEntryLine(raw);
      if (clean.length <= 1 || /^[\d\W]+$/.test(clean)) continue;
      if (clean.split(' ').length > 14) continue;
      heading.push(clean);
      // The joined attempt keeps the raw line ends: cleanEntryLine trims a
      // trailing comma, which would glue the last word of one line to the
      // first word of the next ("SUPPLY, BARCF" -> "SUPPLY BARCF").
      opening.push(collapse(raw.replace(NUMBERED_ITEM, '')));
    }
    if (heading.length === 0) continue;

    let title: string | undefined;
    let organisation: string | undefined;
    const take = (split: { title?: string; organisation?: string }) => {
      if (!title && split.title) title = split.title;
      if (!organisation && split.organisation) {
        organisation = split.organisation;
      }
    };

    // Each line is tried alone first: when one does yield both parts it is
    // precise, and trying the join first would glue the next line's
    // description onto a single-line employer. The join is then used only
    // for what is still missing - the entry often wraps across lines
    // ("Worked at "ORG" in Tamil Nadu." + "As an ECIL Consultant Engineer
    // through T&M ..." on the next line).
    for (const line of heading.slice(0, 3)) {
      if (title && organisation) break;
      take(splitTitleAndOrganisation(line));
    }
    if (!title || !organisation) {
      take(splitTitleAndOrganisation(opening.slice(0, 4).join(' ')));
      // The join can still glue the next line's narration onto the employer
      // ("Example Systems Maintains infrastructure for the billing
      // platform."). A company never continues with a narration verb, so cut
      // the sentence off where it starts.
      if (organisation) organisation = cutNarration(organisation);
    }
    // A lone word like "Systems" is often a wrapped fragment of the role
    // ("... as an ECIL" / "Consultant Engineer through ..."); when the joined
    // attempt yields the full role, prefer it.
    if (title && title.split(' ').length === 1) {
      const richer = splitTitleAndOrganisation(opening.slice(0, 4).join(' '));
      if (richer.title && richer.title.split(' ').length > 1) {
        title = richer.title;
      }
    }

    // "Freelance Software Engineer | Bangalore, India | Nov 2025 - Present"
    // names no employer; the descriptor line under it ("Independent
    // Consultant ...") does - unless that line is another date or place.
    if (!title || !organisation) {
      const titleLine = heading.find((line) => JOB_WORDS.test(line));
      if (titleLine && !title) title = titleLine;
      if (!organisation) {
        for (const candidate of heading) {
          if (candidate === titleLine) continue;
          organisation = fallbackOrganisation(candidate);
          if (organisation) break;
        }
      }
    }

    if (!title || !organisation) continue;

    const entry: ParsedExperience = {
      organisation: (stripEmployerLocation(organisation) || organisation)
        .replace(/\s+\)/g, ')')
        .slice(0, 200),
      title: stripRoleParen(stripTitleTail(title)).slice(0, 150),
    };
    Object.assign(entry, dates);
    entries.push(entry);
    if (entries.length >= RESUME_LIMITS.ENTRIES_MAX) break;
  }
  return entries;
}

/** Lines that belong to the contact block or to a dated entry, never to a summary. */
function isNotSummaryLine(line: string): boolean {
  return (
    RANGE.test(line) ||
    /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/.test(line) ||
    /https?:\/\/|www\.|linkedin\.com|github\.com/i.test(line) ||
    /(?:\+?\d[\d\s-]{8,}\d)/.test(line)
  );
}

/**
 * The summary: the first paragraph of the About section only, cut at a
 * sentence end once it passes ABOUT_PARSED_MAX. A resume's summary is a few
 * sentences; anything beyond that paragraph is another section.
 */
function parseAbout(lines: string[]): string | undefined {
  const paragraph: string[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      if (paragraph.length > 0) break;
      continue;
    }
    if (isNotSummaryLine(line)) break;
    paragraph.push(stripBullet(line));
  }

  const text = collapse(paragraph.join(' '));
  if (!text) return undefined;
  if (text.length <= RESUME_LIMITS.ABOUT_PARSED_MAX) return text;

  const head = text.slice(0, RESUME_LIMITS.ABOUT_PARSED_MAX);
  const lastStop = Math.max(
    head.lastIndexOf('. '),
    head.lastIndexOf('! '),
    head.lastIndexOf('? '),
  );
  if (lastStop >= 80) return head.slice(0, lastStop + 1);
  // No sentence end in reach: cut at a word boundary instead.
  return head.slice(0, head.lastIndexOf(' ')).trimEnd();
}

function cleanUrl(url: string): string {
  return url.replace(/[.,;)]+$/, '');
}

const LINKEDIN_HOST = /(?:^|\.)linkedin\.com$/i;
const LINKEDIN_PROFILE_PATH = /^\/in\/[a-z0-9\-._%]+\/?$/i;
const LINK_MAX_LENGTH = 2048;

export const RESUME_LINK_LIMITS = { MAX_URLS: 20 } as const;

export function normaliseAnnotationLink(value: unknown): { kind: keyof ResumeLinks; url: string } | null {
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (!raw || raw.length > LINK_MAX_LENGTH) return null;
  for (let index = 0; index < raw.length; index += 1) {
    const code = raw.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f || /\s/.test(raw[index])) return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) return null;
  const host = parsed.hostname.toLowerCase();
  parsed.hash = '';
  if (LINKEDIN_HOST.test(host)) {
    return LINKEDIN_PROFILE_PATH.test(parsed.pathname)
      ? { kind: 'linkedin', url: parsed.href }
      : null;
  }
  return { kind: 'portfolio', url: parsed.href };
}

export function normaliseResumeLinks(value: unknown): ResumeLinks {
  const links: ResumeLinks = {};
  if (!value || typeof value !== 'object') return links;
  const entries: [string | null, unknown][] = Array.isArray(value)
    ? value.map((item): [null, unknown] => [null, item])
    : Object.entries(value as Record<string, unknown>);
  let accepted = 0;
  for (const [key, raw] of entries) {
    if (accepted >= RESUME_LINK_LIMITS.MAX_URLS) break;
    if (key !== null && key !== 'linkedin' && key !== 'portfolio') continue;
    const link = normaliseAnnotationLink(raw);
    if (!link || (key !== null && link.kind !== key) || links[link.kind]) continue;
    links[link.kind] = link.url;
    accepted += 1;
  }
  return links;
}

function parseLinks(text: string): { linkedin?: string; portfolio?: string } {
  const links: { linkedin?: string; portfolio?: string } = {};

  const linkedin =
    /(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/in\/[\w\-%.]+/i.exec(text);
  if (linkedin) {
    const url = cleanUrl(linkedin[0]);
    links.linkedin = /^https?:/i.test(url) ? url : `https://${url}`;
  }

  const labelled =
    /(?:portfolio|website|blog|web)\s*[:-]\s*(https?:\/\/[^\s)]+)/i.exec(text);
  if (labelled) {
    links.portfolio = cleanUrl(labelled[1]);
  } else {
    const github = /(?:https?:\/\/)?(?:www\.)?github\.com\/[\w\-.]+/i.exec(text);
    if (github) {
      const url = cleanUrl(github[0]);
      links.portfolio = /^https?:/i.test(url) ? url : `https://${url}`;
    }
  }
  return links;
}

function parseLocation(lines: string[]): string | undefined {
  const head = lines.slice(0, 14);

  for (const line of head) {
    const labelled = /^(?:location|address|city|based in)\s*[:-]\s*(.+)$/i.exec(
      line.trim(),
    );
    if (labelled)
      return collapse(labelled[1]).slice(0, RESUME_LIMITS.LOCATION_MAX);
  }

  const states = INDIAN_STATES.map((state) => state.replace(/ /g, '\\s+')).join(
    '|',
  );
  const cityState = new RegExp(
    `([A-Z][A-Za-z.]+(?:\\s[A-Z][A-Za-z.]+)?),\\s*(${states})\\b`,
  );
  for (const line of head) {
    const match = cityState.exec(line);
    if (match)
      return `${match[1]}, ${collapse(match[2])}`.slice(
        0,
        RESUME_LIMITS.LOCATION_MAX,
      );
  }
  // "Bangalore, India": resumes abroad (or in any country) name the country
  // instead of a state.
  const countries = Array.from(COUNTRY_TAIL)
    .map((country) => country.replace(/ /g, '\\s+'))
    .join('|');
  const cityCountry = new RegExp(
    `([A-Z][A-Za-z.]+(?:\\s[A-Z][A-Za-z.]+)?),\\s*(${countries})\\b`,
    'i',
  );
  for (const line of head) {
    const match = cityCountry.exec(line);
    if (match)
      return `${match[1]}, ${collapse(match[2])}`.slice(
        0,
        RESUME_LIMITS.LOCATION_MAX,
      );
  }
  return undefined;
}

/* --------------------------------- entry --------------------------------- */

/* ------------------------- two-column entry headers ---------------------- */

const MONTH_WORD = String.raw`(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?`;
const ONE_DATE = String.raw`(?:${MONTH_WORD}\s*)?(?:19|20)\d{2}`;
/** A date, a date range or a status at the END of a line ("VDart  Dec 2025 – May 2026"). */
const DATE_TAIL = new RegExp(
  String.raw`\s+(${ONE_DATE}\s*(?:-|\u2013|\u2014|to|until)\s*(?:${PRESENT}|${ONE_DATE})|${ONE_DATE}|in\s+progress|ongoing|present)\s*$`,
  'i',
);
const SINGLE_DATE = new RegExp(String.raw`^(?:(${MONTH_WORD})\s*)?((?:19|20)\d{2})$`, 'i');
const WORK_MODE_TAIL = /\s+(remote|hybrid|on-?site|work\s+from\s+home|wfh)$/i;

interface DateTail {
  head: string;
  /** The tail as written. */
  raw: string;
  range: DateRange;
}

/**
 * Splits "Organisation  Dec 2025 – May 2026" into the text and its dates. A
 * single month ("Jul 2024") is a one-month entry: it starts and ends then, so
 * it is never shown as still going on, and no other end date is made up.
 */
function splitDateTail(line: string): DateTail | null {
  const match = DATE_TAIL.exec(line);
  if (!match) return null;
  const head = collapse(line.slice(0, match.index));
  if (!head || !/[A-Za-z]{2}/.test(head)) return null;
  const raw = collapse(match[1]);
  let range = findRange(raw);
  if (range.startYear === undefined) {
    const single = SINGLE_DATE.exec(raw);
    const year = single ? validYear(Number(single[2])) : undefined;
    range = {};
    if (year !== undefined) {
      const month = monthNumber(single?.[1]);
      range = { startYear: year, endYear: year };
      if (month) {
        range.startMonth = month;
        range.endMonth = month;
      }
    }
  }
  return { head, raw, range };
}

/** "Associate Data Analyst Intern  Trichy, India" -> the title and the place. */
function splitLocationTail(line: string): { head: string; location?: string } {
  const text = collapse(line);
  const mode = WORK_MODE_TAIL.exec(text);
  if (mode) {
    const head = collapse(text.slice(0, mode.index));
    if (head) return { head, location: mode[1] };
  }
  const comma = text.lastIndexOf(',');
  if (comma > 0) {
    const after = text.slice(comma + 1).trim();
    const before = text.slice(0, comma).trim();
    const known =
      COUNTRY_TAIL.has(after.toLowerCase()) ||
      INDIAN_STATES.some((state) => state.toLowerCase() === after.toLowerCase());
    const words = before.split(' ');
    const city = words[words.length - 1] ?? '';
    if (known && words.length >= 2 && /^[A-Z][A-Za-z.]+$/.test(city) && !NOT_A_CITY.has(city.toLowerCase())) {
      return { head: words.slice(0, -1).join(' '), location: `${city}, ${after}` };
    }
  }
  return { head: text };
}

interface TwoColumnEntry {
  first: string;
  dates: DateTail;
  second?: string;
  location?: string;
  bullets: string[];
}

/**
 * The layout most resume templates (LaTeX, Word, Canva) use for an entry:
 *
 *   Organisation ................ Dec 2025 – May 2026
 *   Role ........................ Trichy, India
 *   – what was done
 *
 * PDF text comes out one visual line at a time, so the right-hand column is
 * glued to the end of each line. Only lines that END in a date open an entry.
 */
function readTwoColumnEntries(lines: string[]): TwoColumnEntry[] {
  const entries: TwoColumnEntry[] = [];
  let current: TwoColumnEntry | null = null;
  let expectSecond = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (hasBullet(line)) {
      if (current) current.bullets.push(collapse(stripBullet(line)));
      expectSecond = false;
      continue;
    }
    const dates = splitDateTail(line);
    if (dates) {
      current = { first: dates.head, dates, bullets: [] };
      entries.push(current);
      expectSecond = true;
      continue;
    }
    if (!current) continue;
    if (expectSecond) {
      const { head, location } = splitLocationTail(line);
      current.second = head;
      if (location) current.location = location;
      expectSecond = false;
    } else if (current.bullets.length) {
      // A wrapped bullet continues on the next line.
      current.bullets[current.bullets.length - 1] += ` ${collapse(line)}`;
    }
  }
  return entries;
}

function twoColumnExperience(lines: string[]): ParsedExperience[] {
  const entries: ParsedExperience[] = [];
  for (const entry of readTwoColumnEntries(lines)) {
    if (!entry.second || entry.dates.range.startYear === undefined) continue;
    // Most layouts put the employer first; some put the role first.
    const roleFirst = JOB_WORDS.test(entry.first) && !JOB_WORDS.test(entry.second);
    const organisation = roleFirst ? entry.second : entry.first;
    const title = roleFirst ? entry.first : entry.second;
    const parsed: ParsedExperience = {
      organisation: (stripEmployerLocation(organisation) || organisation).slice(0, 200),
      title: stripRoleParen(title).slice(0, 150),
      ...entry.dates.range,
    };
    if (entry.location) parsed.location = entry.location;
    if (entry.bullets.length) parsed.highlights = entry.bullets;
    entries.push(parsed);
    if (entries.length >= RESUME_LIMITS.ENTRIES_MAX) break;
  }
  return entries;
}

function twoColumnEducation(lines: string[]): ParsedEducation[] {
  const entries: ParsedEducation[] = [];
  for (const entry of readTwoColumnEntries(lines)) {
    if (!entry.second) continue;
    const level = degreeLevel(entry.second) ?? degreeLevel(entry.first);
    if (!level) continue;
    const degreeFirst = degreeLevel(entry.first) !== undefined && degreeLevel(entry.second) === undefined;
    const institution = degreeFirst ? entry.second : entry.first;
    const degree = (degreeFirst ? entry.first : entry.second).slice(0, RESUME_LIMITS.DEGREE_MAX);
    const parsed: ParsedEducation = { institution: institution.slice(0, 200), level, degree, ...entry.dates.range };
    // "Bachelor of Technology – Information Technology": the field after the dash.
    const field = /\s[\u2013\u2014-]\s+(.+)$/.exec(degree)?.[1] ?? /\b(?:in|of)\s+([A-Z][\w &]+)$/.exec(degree.replace(/^\w+\s+of\s+\w+\s*/, ''))?.[1];
    if (field) parsed.field = collapse(field);
    if (entry.location) parsed.location = entry.location;
    const grade = parseGrade([entry.second, entry.bullets.join(' ')].filter(Boolean).join(' '));
    if (grade) parsed.grade = grade;
    // A single-year "date" on an education line is when it ended, not a one-month course.
    if (parsed.startYear !== undefined && parsed.endYear === parsed.startYear && !/[a-z]/i.test(entry.dates.raw)) {
      delete parsed.startYear;
      delete parsed.startMonth;
      delete parsed.endMonth;
    }
    entries.push(parsed);
    if (entries.length >= RESUME_LIMITS.ENTRIES_MAX) break;
  }
  return entries;
}

/**
 * The richer of two readings of the same section. More entries wins; on a tie
 * the two-column reading wins only when it found the same entries (same
 * names), because it then also carries the field, place and bullets.
 */
function preferRicher<T>(established: T[], twoColumn: T[], nameOf: (entry: T) => string): T[] {
  if (twoColumn.length > established.length) return twoColumn;
  const key = (entry: T) => collapse(nameOf(entry)).toLowerCase();
  if (
    twoColumn.length > 0 &&
    twoColumn.length === established.length &&
    twoColumn.every((entry, index) => key(entry) === key(established[index]))
  ) {
    return twoColumn;
  }
  return established;
}

function preferEducation(established: ParsedEducation[], twoColumn: ParsedEducation[]): ParsedEducation[] {
  const richer = preferRicher(established, twoColumn, (entry) => entry.institution);
  if (twoColumn.length !== established.length) return richer;
  for (let index = 0; index < twoColumn.length; index += 1) {
    const two = twoColumn[index];
    const one = established[index];
    const twoHasDates = two.startYear !== undefined;
    const oneHasDates = one.startYear !== undefined;
    const twoHasSchoolWord = INSTITUTION_WORDS.test(two.institution);
    const oneHasSchoolWord = INSTITUTION_WORDS.test(one.institution);
    if ((twoHasDates && !oneHasDates) || (twoHasSchoolWord && !oneHasSchoolWord)) {
      return twoColumn;
    }
  }
  return richer;
}

/* ------------------------- projects, achievements ------------------------ */

type OtherKind = 'projects' | 'achievements' | 'certifications';

/** The project, achievement and certification sections (all "other" to the profile setup). */
function splitOtherSections(lines: string[]): Record<OtherKind, string[]> {
  const out: Record<OtherKind, string[]> = { projects: [], achievements: [], certifications: [] };
  let current: OtherKind | null = null;
  for (const raw of lines) {
    const line = raw.trim();
    // "ACHIEVEMENTS & LEADERSHIP" is a heading even where the profile setup's
    // own heading list does not know the combination.
    const otherHeading = /^[A-Z][A-Z &/,'-]{3,60}$/.test(line) &&
      /PROJECT|CERTIF|ACHIEVEMENT|AWARD|HONOU?R|LEADERSHIP|ACTIVIT|EXTRA/.test(line);
    if (line && (headingKey(line) !== null || otherHeading)) {
      current = /project/i.test(line)
        ? 'projects'
        : /certif|licen[cs]e/i.test(line)
          ? 'certifications'
          : /achievement|award|honou?r|leadership|extra[\s-]?curricular|activit|position/i.test(line)
            ? 'achievements'
            : null;
      continue;
    }
    if (current) out[current].push(raw);
  }
  return out;
}

function parseProjects(lines: string[]): ParsedProject[] {
  const projects: ParsedProject[] = [];
  for (const entry of readTwoColumnEntries(lines)) {
    const project: ParsedProject = { name: entry.first.slice(0, 200), date: entry.dates.raw };
    if (entry.second) project.subtitle = entry.second;
    if (entry.bullets.length) project.description = entry.bullets.join('\n').slice(0, 3000);
    projects.push(project);
    if (projects.length >= RESUME_LIMITS.PROJECTS_MAX) break;
  }
  return projects;
}

/** One line per bullet; a wrapped bullet is joined back together. */
function parseBulletLines(lines: string[], max: number): string[] {
  const items: string[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (hasBullet(line) || items.length === 0) items.push(collapse(stripBullet(line)));
    else items[items.length - 1] += ` ${collapse(line)}`;
    if (items.length > max) break;
  }
  return items.filter(Boolean).slice(0, max);
}

const CERTIFICATION_ISSUERS = new Set([
  'aws',
  'amazon web services',
  'google',
  'google cloud',
  'microsoft',
  'cisco',
  'oracle',
  'comptia',
  'pmi',
  'coursera',
  'udemy',
  'ibm',
  'redhat',
  'red hat',
  'juniper',
  'vmware',
]);

function certificationYear(text: string): { text: string; year?: number } {
  const value = collapse(text).replace(/[.;]+$/, '');
  const parenthesised = /\s*\(((?:19|20)\d{2})\)\s*$/.exec(value);
  if (parenthesised) {
    return {
      text: collapse(value.slice(0, parenthesised.index)),
      year: validYear(Number(parenthesised[1])),
    };
  }
  const trailing = /\s+((?:19|20)\d{2})\s*$/.exec(value);
  if (trailing) {
    return {
      text: collapse(value.slice(0, trailing.index)),
      year: validYear(Number(trailing[1])),
    };
  }
  return { text: value };
}

function parseCertificationLine(item: string): ParsedCertification | null {
  let { text, year } = certificationYear(item);
  const parts = text.split(/\s*\|\s*/).map((part) => collapse(part)).filter(Boolean);
  let name = parts[0] ?? '';
  if (!year && parts.length > 1 && /^(?:19|20)\d{2}$/.test(parts[parts.length - 1] ?? '')) {
    const last = parts.pop() ?? '';
    year = validYear(Number(last));
  }
  let issuer = parts.length > 1 ? parts.slice(1).join(', ') : undefined;

  const by = /\s+(?:by|from)\s+(.+)$/i.exec(name);
  if (!issuer && by) {
    issuer = collapse(by[1]);
    name = collapse(name.slice(0, by.index));
  }
  if (!issuer) {
    const separator = /\s+[-–—]\s+/g;
    let match: RegExpExecArray | null;
    while ((match = separator.exec(name)) !== null) {
      const tail = collapse(name.slice(match.index + match[0].length));
      if (CERTIFICATION_ISSUERS.has(tail.toLowerCase())) {
        issuer = tail;
        name = collapse(name.slice(0, match.index));
        break;
      }
    }
  }

  if (!name || name.split(' ').length > 20) return null;
  const certification: ParsedCertification = { name: name.slice(0, 150) };
  if (issuer) certification.issuer = issuer.slice(0, 150);
  if (year !== undefined) certification.year = year;
  return certification;
}

function certificationLines(lines: string[], max: number): string[] {
  const items: string[] = [];
  const startWord =
    /\b(?:certif\w*|license|licen[cs]e|architect|engineer|professional|practitioner|administrator|specialty)\b/i;
  for (const raw of lines) {
    const line = collapse(raw.trim());
    if (!line) continue;
    const bulleted = hasBullet(line);
    const text = collapse(stripBullet(line));
    if (bulleted || items.length === 0 || startWord.test(text)) {
      items.push(text);
    } else {
      items[items.length - 1] += ` ${text}`;
    }
    if (items.length > max) break;
  }
  return items.filter(Boolean).slice(0, max);
}

function parseCertifications(lines: string[]): ParsedCertification[] {
  const out: ParsedCertification[] = [];
  for (const item of certificationLines(lines, RESUME_LIMITS.CERTIFICATIONS_MAX)) {
    const certification = parseCertificationLine(item);
    if (certification) out.push(certification);
  }
  return out;
}

export function parseResumeText(input: string, links?: ResumeLinks): ParsedResume {
  const text = input.replace(/\r\n?/g, '\n').replace(/ /g, ' ');
  const lines = text.split('\n');
  const sections = splitSections(lines);

  const result: ParsedResume = {
    education: preferEducation(parseEducation(sections.education), twoColumnEducation(sections.education)),
    experience: preferRicher(parseExperience(sections.experience), twoColumnExperience(sections.experience), (entry) => `${entry.organisation}|${entry.title}`),
    skills: parseSkills(sections.skills),
    languages: parseLanguages(sections.languages),
  };

  const other = splitOtherSections(lines);
  const projects = parseProjects(other.projects);
  if (projects.length) result.projects = projects;
  const achievements = parseBulletLines(other.achievements, RESUME_LIMITS.ACHIEVEMENTS_MAX);
  if (achievements.length) result.achievements = achievements;
  const certifications = parseCertifications(other.certifications);
  if (certifications.length) result.certifications = certifications;

  const firstLine = lines.map((line) => line.trim()).find(Boolean);
  if (
    firstLine &&
    /^[A-Za-z][A-Za-z.'\- ]{2,60}$/.test(firstLine) &&
    firstLine.split(' ').length <= 4 &&
    !headingKey(firstLine)
  ) {
    result.fullName = collapse(firstLine).slice(0, RESUME_LIMITS.NAME_MAX);
  }

  const email = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/.exec(text);
  if (email) result.email = email[0].toLowerCase();

  const location = parseLocation(
    sections.header.length ? sections.header : lines,
  );
  if (location) result.location = location;

  const about = parseAbout(sections.about);
  if (about) result.about = about;

  const annotationLinks = normaliseResumeLinks(links);
  const textLinks = parseLinks(text);
  const linkedin = textLinks.linkedin ?? annotationLinks.linkedin;
  if (linkedin) result.linkedin = linkedin;
  const portfolio = textLinks.portfolio ?? annotationLinks.portfolio;
  if (portfolio) result.portfolio = portfolio;
  return result;
}
