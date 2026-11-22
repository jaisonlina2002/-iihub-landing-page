import { domainOfType } from "@/features/post/post-schema";

/**
 * Turns the raw text of a picked PDF into a Description, shaped by the kind
 * of post being written.
 *
 * Each of the four post domains expects a different document, so each has
 * its own three output sections and the headings that feed them:
 *
 *   academic_research     (UG STEM / PG project, thesis, research paper)
 *     Abstract & Problem Statement · Methodology & Technology · Key Outcomes & Results
 *   ventures_innovation   (startup idea / venture, problem statement)
 *     Value Proposition & Problem · Market, Audience & Traction · Solution & Business Model
 *   talent_opportunities  (internship, job, freelance gig, mentor opportunity)
 *     Role Overview · Responsibilities & Deliverables · Skills & Qualifications
 *   ecosystem_enablement  (hackathon, challenge, funding opportunity, lab resource)
 *     Theme & Objectives · Timeline, Stages & Eligibility · Submission & Evaluation
 *
 * The PDF is split into blocks at the headings it recognises ("2. Methodology",
 * "Key Responsibilities:", "Abstract—…", a slide title "Traction"…). Each output
 * section takes up to four bullets from its matching blocks — the document's
 * own list items when it has them, otherwise its sentences (or, for slide
 * fragments without full stops, its lines). Headings the profile does not use
 * (References, Team, Contact…) still end the block before them, so they never
 * leak in.
 *
 * When nothing in the PDF matches the post's profile — or the type is unknown —
 * it falls back to `summarizePdfText`: the abstract, or the opening text, as
 * one paragraph. A PDF with no usable text gives "".
 */

export const PDF_SUMMARY_MAX = 1500;
export const STRUCTURED_SUMMARY_MAX = 2500;

/** Shorter than this is not worth putting in the Description. */
const MIN_USEFUL = 40;
const BULLETS_PER_SECTION = 4;
const BULLET_MAX = 220;

export type SummaryCategory = "research" | "venture" | "opportunity" | "event";

const DOMAIN_CATEGORY: Record<string, SummaryCategory> = {
  academic_research: "research",
  ventures_innovation: "venture",
  talent_opportunities: "opportunity",
  ecosystem_enablement: "event",
};

/** The profile for a post type (or a domain id, or a category name itself). */
export function summaryCategoryOf(postType: string): SummaryCategory | null {
  if ((Object.values(DOMAIN_CATEGORY) as string[]).includes(postType)) return postType as SummaryCategory;
  if (DOMAIN_CATEGORY[postType]) return DOMAIN_CATEGORY[postType];
  const domain = domainOfType(postType) as string | null | undefined;
  return (domain && DOMAIN_CATEGORY[domain]) || null;
}

/* ------------------------------------------------------ heading profiles */

/** "role overview", "skills & qualifications" → one heading regex (and/& alike, optional the/our). */
function phrases(...list: string[]): RegExp {
  const alternatives = list.map((p) =>
    p
      .trim()
      .toLowerCase()
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      .replace(/\s+(?:&|and)\s+/g, "\\s*(?:&|and)\\s*")
      .replace(/\s+/g, "\\s+"),
  );
  return new RegExp(`^(?:(?:the|our)\\s+)?(?:${alternatives.join("|")})$`, "i");
}

interface SectionSpec {
  title: string;
  /** Headings that feed this section. */
  primary: RegExp;
  /** Used only when no primary heading is in the document. */
  fallback?: RegExp;
}

const PROFILES: Record<SummaryCategory, SectionSpec[]> = {
  research: [
    {
      title: "Abstract & Problem Statement",
      primary: phrases("abstract", "executive summary", "summary", "synopsis", "problem statement", "problem definition", "problem", "objective", "objectives", "aim", "aims and objectives"),
      fallback: phrases("introduction", "background", "motivation"),
    },
    {
      title: "Methodology & Technology",
      primary: phrases(
        "methodology", "methods", "method", "materials and methods", "approach", "proposed approach", "proposed method",
        "proposed system", "proposed solution", "proposed work", "system design", "system architecture", "architecture",
        "design", "implementation", "technology stack", "tech stack", "tools and technologies", "technologies used",
        "experimental setup", "hardware and software",
      ),
    },
    {
      title: "Key Outcomes & Results",
      primary: phrases(
        "results", "result", "results and discussion", "outcomes", "expected outcomes", "key outcomes", "key results",
        "findings", "key findings", "evaluation", "performance evaluation", "experimental results", "conclusion",
        "conclusions", "conclusion and future work",
      ),
    },
  ],
  venture: [
    {
      title: "Value Proposition & Problem",
      primary: phrases("value proposition", "unique value proposition", "problem", "problem statement", "the problem we solve", "pain points", "pain point", "why now", "executive summary", "summary"),
    },
    {
      title: "Market, Audience & Traction",
      primary: phrases(
        "market", "market size", "market opportunity", "target market", "target audience", "target customers",
        "customer segments", "customers", "traction", "go to market", "go-to-market", "go-to-market strategy",
        "competition", "competitive landscape", "milestones",
      ),
    },
    {
      title: "Solution & Business Model",
      primary: phrases("solution", "our solution", "solution overview", "product", "product overview", "how it works", "business model", "revenue model", "pricing", "monetization", "monetisation"),
    },
  ],
  opportunity: [
    {
      title: "Role Overview",
      primary: phrases(
        "role overview", "about the role", "about the position", "about the internship", "about the job", "job summary",
        "position summary", "job description", "role description", "overview", "objective", "purpose", "the opportunity",
        "opportunity",
      ),
    },
    {
      title: "Responsibilities & Deliverables",
      primary: phrases(
        "responsibilities", "key responsibilities", "roles and responsibilities", "duties", "key duties", "what you will do",
        "what you'll do", "deliverables", "key deliverables", "scope of work", "scope", "expectations",
      ),
    },
    {
      title: "Skills & Qualifications",
      primary: phrases(
        "requirements", "required skills", "skills", "skills required", "key skills", "technical skills", "qualifications",
        "required qualifications", "preferred qualifications", "eligibility", "eligibility criteria", "who can apply",
        "what we're looking for", "what we are looking for", "must have", "must-have", "nice to have", "good to have",
        "who you are",
      ),
    },
  ],
  event: [
    {
      title: "Theme & Objectives",
      primary: phrases(
        "theme", "themes", "event theme", "tracks", "problem statements", "about the event", "about the hackathon",
        "about the challenge", "about the competition", "about the program", "about the programme", "about the scheme",
        "overview", "objective", "objectives", "goals", "purpose",
      ),
    },
    {
      title: "Timeline, Stages & Eligibility",
      primary: phrases(
        "timeline", "important dates", "key dates", "schedule", "agenda", "event schedule", "stages", "rounds", "phases",
        "structure", "format", "eligibility", "eligibility criteria", "who can participate", "who can apply",
        "team size", "team composition", "registration",
      ),
    },
    {
      title: "Submission & Evaluation",
      primary: phrases(
        "submission", "submissions", "submission guidelines", "submission requirements", "deliverables", "rules",
        "rules and regulations", "guidelines", "judging", "judging criteria", "evaluation", "evaluation criteria",
        "assessment criteria", "selection criteria", "selection process", "how to apply", "application process",
      ),
    },
  ],
};

/** Headings no profile uses: they still end the block before them. */
const BOUNDARY = phrases(
  "introduction", "background", "motivation", "literature review", "literature survey", "related work",
  "references", "bibliography", "acknowledgement", "acknowledgements", "acknowledgment", "acknowledgments",
  "appendix", "table of contents", "contents", "list of figures", "list of tables", "keywords", "key words",
  "index terms", "future work", "future scope", "team", "our team", "about us", "about the company", "contact",
  "contact us", "contact details", "declaration", "certificate", "prizes", "rewards", "prizes and rewards",
  "benefits", "perks", "stipend", "compensation", "location", "faq", "faqs", "thank you", "ask", "the ask",
);

const ALL_HEADINGS: RegExp[] = [
  BOUNDARY,
  ...Object.values(PROFILES).flatMap((specs) => specs.flatMap((s) => (s.fallback ? [s.primary, s.fallback] : [s.primary]))),
];

/* ------------------------------------------------------------- parsing */

const NUMBERING = /^(?:(?:section|chapter)\s+)?(?:(?:\d+(?:\.\d+)*|[IVXLC]+)[.)]?|[A-Za-z][.)])\s+/;
const LIST_ITEM = /^\s*(?:[•●▪◦‣■□➢►✓✔*\-–]|\(?\d{1,2}[.)]|\(?[a-z][.)])\s+/;

function cleanHeading(text: string): string {
  return text.replace(NUMBERING, "").replace(/[\s:.\-–—|]+$/, "").replace(/\s+/g, " ").trim();
}

const isKnownHeading = (h: string) => h.length > 0 && ALL_HEADINGS.some((r) => r.test(h));

interface Block {
  heading: string;
  lines: string[];
}

/** A heading line, alone ("3. Methodology") or with its text after a colon/dash ("Eligibility: …"). */
function headingOf(line: string): { heading: string; rest: string } | null {
  const t = line.trim();
  if (!t) return null;
  const inline = t.match(/^(.{2,60}?)\s*[:–—]\s*(.+)$/);
  if (inline) {
    const heading = cleanHeading(inline[1]);
    if (isKnownHeading(heading)) return { heading, rest: inline[2] };
  }
  if (t.length <= 80) {
    const heading = cleanHeading(t);
    if (isKnownHeading(heading)) return { heading, rest: "" };
  }
  return null;
}

function blocksOf(text: string): Block[] {
  const blocks: Block[] = [];
  let current: Block | null = null;
  for (const line of text.split("\n")) {
    const found = headingOf(line);
    if (found) {
      current = { heading: found.heading, lines: found.rest ? [found.rest] : [] };
      blocks.push(current);
    } else if (current) {
      current.lines.push(line);
    }
  }
  return blocks;
}

function tidy(text: string): string {
  return text
    .replace(/\u0000/g, "")
    .replace(/-\n(?=[a-z])/g, "") // "senso-\nrs" → "sensors"
    .replace(/\s*\n\s*/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function clip(text: string): string {
  if (text.length <= BULLET_MAX) return text;
  const cut = text.slice(0, BULLET_MAX - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > BULLET_MAX * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:]+$/, "")}…`;
}

function sentencesOf(text: string): string[] {
  return text.replace(/([.!?])\s+(?=[A-Z0-9"“(])/g, "$1\u0001").split("\u0001");
}

/** A block's content as bullets: its own list items, else its sentences, else its lines. */
function bulletsOf(lines: string[]): string[] {
  const clean = lines.map((l) => l.trim()).filter(Boolean);
  if (clean.length === 0) return [];
  let items: string[];
  if (clean.filter((l) => LIST_ITEM.test(l)).length >= 2) {
    items = [];
    for (const line of clean) {
      if (LIST_ITEM.test(line)) items.push(line.replace(LIST_ITEM, ""));
      else if (items.length > 0) items[items.length - 1] += `\n${line}`;
      else items.push(line);
    }
  } else {
    const text = tidy(clean.join("\n"));
    const sentences = sentencesOf(text);
    // Slide fragments have no full stops: keep them as the slide's lines.
    items = sentences.length >= 2 || /[.!?]$/.test(text) ? sentences : clean;
  }
  return items
    .map((item) => clip(tidy(item)))
    .filter((item) => item.split(/\s+/).length >= 3);
}

/* ----------------------------------------------------------- summaries */

const ABSTRACT =
  /(?:^|\n)\s*abstract\b[\s:.\-–—]*([\s\S]+?)(?=\n\s*(?:key\s?words?|index terms|(?:(?:1|I)\.?\s*)?introduction)\b|$)/i;

function normalize(raw: string): string {
  return (raw ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/[’‘]/g, "'")
    .replace(/[ \t]+/g, " ")
    .trim();
}

/**
 * The plain fallback: the abstract when there is one, otherwise the opening
 * text — one paragraph, cut at a sentence end, at most `max` characters.
 */
export function summarizePdfText(raw: string, max: number = PDF_SUMMARY_MAX): string {
  const text = normalize(raw);
  if (!text) return "";

  const abstract = text.match(ABSTRACT)?.[1];
  const chosen = tidy(abstract && tidy(abstract).length >= MIN_USEFUL ? abstract : text);
  if (chosen.length < MIN_USEFUL) return "";
  if (chosen.length <= max) return chosen;

  const cut = chosen.slice(0, max);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "));
  return end > max * 0.5 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(" ")).trimEnd()}…`;
}

/**
 * The Description for `postType` from a PDF's text: headed sections with "•"
 * bullets when the document has the headings this kind of post expects,
 * otherwise the plain abstract / opening summary.
 */
export function generateSummary(rawText: string, postType: string, max: number = STRUCTURED_SUMMARY_MAX): string {
  const text = normalize(rawText);
  if (!text) return "";
  const category = summaryCategoryOf(postType);
  if (!category) return summarizePdfText(text);

  const blocks = blocksOf(text);
  const used = new Set<Block>();
  const sections: { title: string; bullets: string[] }[] = [];

  for (const spec of PROFILES[category]) {
    let matching = blocks.filter((b) => !used.has(b) && spec.primary.test(b.heading));
    if (matching.length === 0 && spec.fallback) {
      matching = blocks.filter((b) => !used.has(b) && spec.fallback!.test(b.heading));
    }
    const bullets: string[] = [];
    for (const block of matching) {
      used.add(block);
      for (const bullet of bulletsOf(block.lines)) {
        if (bullets.length >= BULLETS_PER_SECTION) break;
        if (!bullets.includes(bullet)) bullets.push(bullet);
      }
    }
    if (bullets.length > 0) sections.push({ title: spec.title, bullets });
  }

  if (sections.length === 0) return summarizePdfText(text);

  // Whole sections and whole bullets only, never a cut mid-line.
  let out = "";
  for (const section of sections) {
    let piece = `${out ? "\n\n" : ""}${section.title}`;
    let added = 0;
    for (const bullet of section.bullets) {
      const line = `\n• ${bullet}`;
      if (out.length + piece.length + line.length > max) break;
      piece += line;
      added++;
    }
    if (added === 0) break;
    out += piece;
  }
  return out || summarizePdfText(text);
}
