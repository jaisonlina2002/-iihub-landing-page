/**
 * Turns the plain text of a resume into the fields the profile setup asks for.
 *
 * This is a rule-based reader, not a guess at what the person meant: it only
 * returns what the text actually says, and leaves a field out when it cannot
 * find it. The web page uses the result to PRE-FILL empty fields and always
 * asks the person to review them.
 *
 * It is a pure function (text in, object out) so every rule can be tested.
 */

export interface ParsedEducation {
  institution: string;
  level: 'school' | 'higher_secondary' | 'diploma' | 'bachelor' | 'master' | 'phd';
  degree?: string;
  startYear?: number;
  startMonth?: number;
  endYear?: number;
  endMonth?: number;
  grade?: string;
}

export interface ParsedExperience {
  organisation: string;
  title: string;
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
}

/** Caps that mirror PROFILE_LIMITS, so a parsed resume is always saveable. */
export const RESUME_LIMITS = {
  ENTRIES_MAX: 10,
  SKILLS_MAX: 30,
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
    pattern:
      /^((work|professional|relevant|industry|employment)\s+)?(experience|history)$|^employment$|^internships?$/i,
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
const DATE = String.raw`(?:(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?,?\s*)?((?:19|20)\d{2})`;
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
    pattern: /\b(sslc|ssc|10th|class x\b|matriculation|secondary school|high school|cbse|icse)\b/i,
    level: 'school',
  },
];

const SPOKEN_LEVELS: { pattern: RegExp; level: string }[] = [
  { pattern: /native|mother\s*tongue|bilingual/i, level: 'Native' },
  { pattern: /fluent|proficient|professional|advanced|full\s+working/i, level: 'Fluent' },
  { pattern: /conversational|intermediate|working|good/i, level: 'Conversational' },
  { pattern: /basic|beginner|elementary|limited|read|write/i, level: 'Basic' },
];

/* ------------------------------ small helpers ---------------------------- */

const collapse = (value: string) => value.replace(/\s+/g, ' ').trim();

/** Bullets and decoration at the start of a line. */
const stripBullet = (line: string) =>
  line.replace(/^[\s•●▪◦‣⁃*>\-–—~+]+/, '').trim();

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
  const cleaned = line.replace(/[:—–|_#*=•]+/g, ' ').replace(/\s+/g, ' ').trim();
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
  'summary', 'profile', 'about', 'me', 'objective', 'career',
  'education', 'educational', 'academic', 'academics', 'qualification',
  'qualifications', 'background', 'details', 'detail', 'training',
  'work', 'experience', 'history', 'employment', 'internship', 'internships',
  'job', 'jobs', 'professional', 'relevant', 'industry',
  'skills', 'skill', 'technical', 'soft', 'software', 'computer',
  'programming', 'core', 'key', 'competencies', 'competency', 'expertise',
  'proficiency', 'proficiencies', 'areas', 'area',
  'tools', 'tool', 'technologies', 'technology', 'equipment', 'instruments',
  'instrument', 'lab', 'laboratory', 'techniques', 'technique', 'analysis',
  'simulation', 'design', 'engineering', 'drafting', 'digital', 'clinical',
  'research', 'creative',
  'languages', 'language', 'known', 'spoken',
  'projects', 'project', 'certifications', 'certification', 'certificates',
  'certificate', 'achievements', 'achievement', 'awards', 'award',
  'publications', 'publication', 'interests', 'interest', 'hobbies', 'hobby',
  'references', 'reference', 'declaration', 'personal', 'information',
  'extracurricular', 'curricular', 'volunteer', 'volunteering', 'activities',
  'activity', 'courses', 'course', 'coursework', 'workshops', 'workshop',
  'positions', 'position', 'responsibility', 'responsibilities',
  'memberships', 'membership', 'strengths', 'strength',
  'secondary', 'higher', 'senior', 'primary', 'school', 'schooling',
  'matriculation', 'board', 'examination', 'examinations', 'level', 'levels',
  'and', 'or', 'the', 'in', 'of',
]);

/** A compound heading the exact patterns above did not name, e.g. "TECHNICAL AND SOFTWARE SKILLS". */
function headingKeyFromWords(cleaned: string): Exclude<SectionKey, 'header'> | null {
  // A heading is not a sentence or a dated line.
  if (/[.,;@\d]/.test(cleaned)) return null;
  const words = cleaned.toLowerCase().split(/[^a-z]+/).filter(Boolean);
  if (words.length === 0 || words.length > 6) return null;
  if (!words.every((word) => HEADING_WORDS.has(word))) return null;

  const has = (...needles: string[]) => needles.some((word) => words.includes(word));
  // "PROGRAMMING LANGUAGES" is caught by the exact skills pattern first.
  if (has('languages', 'language')) return 'languages';
  if (has('education', 'educational', 'academic', 'academics', 'qualification',
    'qualifications', 'school', 'schooling', 'matriculation')) return 'education';
  if (has('experience', 'employment', 'internship', 'internships', 'history')) return 'experience';
  if (has('skills', 'skill', 'expertise', 'competencies', 'competency',
    'proficiency', 'proficiencies', 'tools', 'tool', 'technologies',
    'technology', 'equipment', 'instruments', 'instrument', 'techniques',
    'technique', 'software')) return 'skills';
  if (has('projects', 'project', 'certifications', 'certification',
    'certificates', 'certificate', 'achievements', 'achievement', 'awards',
    'award', 'publications', 'publication', 'interests', 'interest', 'hobbies',
    'hobby', 'references', 'reference', 'declaration', 'extracurricular',
    'volunteer', 'volunteering', 'activities', 'activity', 'courses', 'course',
    'coursework', 'workshops', 'workshop', 'positions', 'position',
    'responsibility', 'responsibilities', 'memberships', 'membership',
    'strengths', 'strength')) return 'other';
  return null;
}

function headingKey(line: string): Exclude<SectionKey, 'header'> | null {
  const cleaned = line
    .replace(/[:—–|_#*=•]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || cleaned.length > 60) return null;
  for (const { key, pattern } of HEADINGS) {
    if (pattern.test(cleaned)) return key;
  }
  return headingKeyFromWords(cleaned);
}

/** A heading glued to the end of the previous line by PDF extraction. */
function splitTrailingHeading(
  line: string,
): { content: string; heading: string } | null {
  const match = /^(.*[.!?])\s+((?:[A-Z][A-Z0-9&/'-]*\s*){2,}:?)$/.exec(line.trim());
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
    const lineHasRange = RANGE.test(line);
    const lineHasDegree = degreeLevel(line) !== undefined;
    // Numbered resumes have no blank lines and often no date ranges, so the
    // number itself has to start the next entry. A second degree also starts
    // one (a school entry after a degree entry).
    if (
      (NUMBERED_ITEM.test(line) && block.length > 0) ||
      (lineHasDegree && hasDegree) ||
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

function parseSkills(lines: string[]): string[] {
  const seen = new Set<string>();
  const skills: string[] = [];

  for (const raw of lines) {
    let line = stripBullet(raw);
    if (!line) continue;
    // "Programming: Python, Java" -> keep what follows the label.
    const label = /^[A-Za-z][A-Za-z &/+.-]{1,30}:\s*(.+)$/.exec(line);
    if (label) line = label[1];

    for (const part of line.split(/[,;|•·●]+/)) {
      const skill = collapse(stripBullet(part));
      if (!skill || skill.length > RESUME_LIMITS.SKILL_LENGTH_MAX) continue;
      if (skill.split(' ').length > 5) continue;
      if (/^[\d\W]+$/.test(skill)) continue;
      const key = skill.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      skills.push(skill);
      if (skills.length >= RESUME_LIMITS.SKILLS_MAX) return skills;
    }
  }
  return skills;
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
  const cgpa = /(?:cgpa|gpa)\s*[:-]?\s*(\d{1,2}(?:\.\d{1,2})?)(?:\s*\/\s*(?:10|4))?/i.exec(text);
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
    /\b(?:knowledge|worked|working|responsible|handled|basic|ability)\b/i.test(segment) ||
    /[.!?]\s+\S/.test(segment);

  for (const block of toBlocks(lines)) {
    const text = block.join(' ');
    const dates = findRange(text);

    // Work segment by segment, because one line often holds both:
    // "B.Tech, Computer Science - IIT Madras".
    const segments = block
      .flatMap((line) =>
        stripRange(stripBullet(line.replace(NUMBERED_ITEM, ''))).split(/\s[|–—-]\s|,\s*(?=[A-Z0-9])|\s\|\s/),
      )
      .map((segment) => collapse(segment).replace(/^[,;-]+|[,;-]+$/g, ''))
      .filter(Boolean);

    const institutionLine =
      segments.find((s) => INSTITUTION_WORDS.test(s) && !degreeLevel(s)) ??
      segments.find((s) => INSTITUTION_WORDS.test(s));
    const degreeSegments = segments.filter(
      (s) => degreeLevel(s) && s !== institutionLine,
    );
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

    const entry: ParsedEducation = {
      institution: collapse(institution).slice(0, 200),
      level,
    };
    if (degreeText) {
      const detail = degreeSegments.slice(0, 2).join(', ');
      entry.degree = detail.slice(0, RESUME_LIMITS.DEGREE_MAX);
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
function splitTitleAndOrganisation(
  line: string,
): { title?: string; organisation?: string } {
  // Prose entries ("1. Worked at B.S. Venkatadri Instruments as Service
  // Engineer") have no "Title at Org" shape, but they do name both parts.
  const worked =
    /^(?:worked|working|interned|interning|served|serving|employed|joined)\b(.*)$/i.exec(line);
  if (worked) {
    const rest = collapse(worked[1]);
    const asMatch = /^(.*?)\s+(?:as|in\s+the\s+role\s+of)\s+(.+)$/i.exec(rest);
    if (asMatch) {
      const role = collapse(
        asMatch[2].split(/\s+(?:from|since|during|between)\s+|,\s*/i)[0],
      ).replace(/^(?:an?|the)\s+/i, '');
      const at = /^(?:at|with|in|for)\s+(.+)$/i.exec(collapse(asMatch[1]));
      // "Acme Labs, Chennai" names the employer and the city; keep the employer.
      const organisation = at ? collapse(at[1].split(/\s*,\s*/)[0]) : '';
      if (role && organisation) return { title: role, organisation };
    }
  }

  const parts = line
    .split(/\s+(?:at|@)\s+|\s[|–—-]\s|,\s+/i)
    .map((part) => collapse(part))
    .filter(Boolean);
  if (parts.length < 2) return {};

  const titleIndex = parts.findIndex((part) => JOB_WORDS.test(part));
  if (titleIndex === -1) return {};
  const title = parts[titleIndex];
  const organisation = parts.find((_, index) => index !== titleIndex);
  return { title, organisation };
}

function parseExperience(lines: string[]): ParsedExperience[] {
  const entries: ParsedExperience[] = [];

  for (const block of toBlocks(lines)) {
    const text = block.join(' ');
    const dates = findRange(text);

    const candidates = block
      .map((line) => cleanEntryLine(line))
      .filter((line) => line.length > 1);
    if (candidates.length === 0) continue;

    // Bullet-point descriptions are never the title or the employer.
    const heading = block
      .map((line, index) => ({ raw: line, clean: candidates[index] }))
      .filter(
        ({ raw, clean }) =>
          clean && !/^[•●▪◦\-*]/.test(raw.trim()) && clean.split(' ').length <= 14,
      )
      .map(({ clean }) => clean);

    let title: string | undefined;
    let organisation: string | undefined;

    for (const line of heading.slice(0, 2)) {
      const split = splitTitleAndOrganisation(line);
      if (split.title && split.organisation) {
        ({ title, organisation } = split);
        break;
      }
    }

    if (!title || !organisation) {
      const titleLine = heading.find((line) => JOB_WORDS.test(line));
      const other = heading.find((line) => line !== titleLine);
      if (titleLine && other) {
        title = titleLine;
        organisation = other;
      }
    }

    if (!title || !organisation) continue;

    const entry: ParsedExperience = {
      organisation: organisation.slice(0, 200),
      title: title.slice(0, 150),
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
  const lastStop = Math.max(head.lastIndexOf('. '), head.lastIndexOf('! '), head.lastIndexOf('? '));
  if (lastStop >= 80) return head.slice(0, lastStop + 1);
  // No sentence end in reach: cut at a word boundary instead.
  return head.slice(0, head.lastIndexOf(' ')).trimEnd();
}

function parseLinks(text: string): { linkedin?: string; portfolio?: string } {
  const links: { linkedin?: string; portfolio?: string } = {};

  const linkedin = /(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/in\/[\w\-%.]+/i.exec(text);
  if (linkedin) {
    links.linkedin = /^https?:/i.test(linkedin[0]) ? linkedin[0] : `https://${linkedin[0]}`;
  }

  const github = /(?:https?:\/\/)?(?:www\.)?github\.com\/[\w\-.]+/i.exec(text);
  if (github) {
    links.portfolio = /^https?:/i.test(github[0]) ? github[0] : `https://${github[0]}`;
  } else {
    const labelled = /(?:portfolio|website|blog|web)\s*[:-]\s*(https?:\/\/[^\s)]+)/i.exec(text);
    if (labelled) links.portfolio = labelled[1];
  }
  return links;
}

function parseLocation(lines: string[]): string | undefined {
  const head = lines.slice(0, 14);

  for (const line of head) {
    const labelled = /^(?:location|address|city|based in)\s*[:-]\s*(.+)$/i.exec(line.trim());
    if (labelled) return collapse(labelled[1]).slice(0, RESUME_LIMITS.LOCATION_MAX);
  }

  const states = INDIAN_STATES.map((state) => state.replace(/ /g, '\\s+')).join('|');
  const cityState = new RegExp(`([A-Z][A-Za-z.]+(?:\\s[A-Z][A-Za-z.]+)?),\\s*(${states})\\b`);
  for (const line of head) {
    const match = cityState.exec(line);
    if (match) return `${match[1]}, ${collapse(match[2])}`.slice(0, RESUME_LIMITS.LOCATION_MAX);
  }
  return undefined;
}

/* --------------------------------- entry --------------------------------- */

export function parseResumeText(input: string): ParsedResume {
  const text = input.replace(/\r\n?/g, '\n').replace(/ /g, ' ');
  const lines = text.split('\n');
  const sections = splitSections(lines);

  const result: ParsedResume = {
    education: parseEducation(sections.education),
    experience: parseExperience(sections.experience),
    skills: parseSkills(sections.skills),
    languages: parseLanguages(sections.languages),
  };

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

  const location = parseLocation(sections.header.length ? sections.header : lines);
  if (location) result.location = location;

  const about = parseAbout(sections.about);
  if (about) result.about = about;

  Object.assign(result, parseLinks(text));
  return result;
}
