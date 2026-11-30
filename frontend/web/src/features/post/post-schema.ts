import type { PostDomainId } from '@shared/types/posts';

/**
 * One schema per post type: the fields the create form asks for, which of them
 * are required to publish, and how the published post is drawn in the feed.
 * The field lists come from the I2HUB design (the "Post Types Directory" and
 * "Create a Post Composer" screens): every type has its own mandatory fields,
 * and a few fields (location, an apply or registration link, a deadline) are
 * shared where they make sense.
 *
 * Saving a draft never requires any of this; only publishing does. The values
 * are stored in the post's `details`, keyed by the field keys below.
 */

/**
 * `datetime`      a date picker plus an optional time picker: "2027-01-10" or "2027-01-10T10:00".
 * `availability`  day buttons plus opening and closing times, saved as text: "Mon–Fri, 10:00–17:00".
 * `map`           a map location: a pinned point or a pasted map link, saved as the link.
 */
export type FieldKind = 'text' | 'textarea' | 'select' | 'choice' | 'date' | 'datetime' | 'availability' | 'map' | 'number' | 'url';

export interface ChoiceOption {
  value: string;
  label: string;
  /** One line under the label on the choice card. */
  note: string;
}

export interface FieldDef {
  /** Stable key in `details`. */
  key: string;
  label: string;
  kind: FieldKind;
  /** Structured people stored as a JSON list in the field's detail key. */
  personMode?: 'single' | 'list';
  placeholder?: string;
  /** Small helper line under the field. */
  hint?: string;
  /** Options for `select` (plain strings) or `choice` (cards). */
  options?: readonly string[] | readonly ChoiceOption[];
  /** Must be filled to publish (a draft may leave it empty). */
  required?: boolean;
  /** Takes the whole row; short fields share a row two to a line. */
  wide?: boolean;
  /** A currency sign shown before a number or amount. */
  prefix?: string;
  /** Smallest allowed number, for `number` fields. */
  min?: number;
  /**
   * `select` only: several options may be picked. The value is saved as one
   * string joined with ", " (see joinMulti / splitMulti), so `details` stays
   * a flat record of strings.
   */
  multiple?: boolean;
  /** `url` only: an email address is accepted too (shown as a mail link). */
  acceptsEmail?: boolean;
  /** A short heading shown above this field, starting a group of fields. */
  section?: string;
}

/**
 * Structured patent record, collected only when a post's IP status is
 * "Patented" (academic/research and ventures/innovation posts). The values are
 * public record — a granted or published patent is public by definition — so
 * they ride in `details` as ordinary facts; the technical body and files stay
 * behind the NDA gate. Each key is also a schema-style field so the create
 * form and card display can share one definition.
 */
export const PATENT_DETAIL_FIELDS: readonly FieldDef[] = [
  { key: 'patentApplicationNumber', label: 'Application number', kind: 'text', required: true, placeholder: 'e.g., 1432/MUMNP/2010' },
  { key: 'patentGrantDate', label: 'Patent date of grant', kind: 'date' },
  { key: 'patentTitle', label: 'Title of invention', kind: 'text', required: true, wide: true, placeholder: 'As recorded on the patent' },
  { key: 'patentNumber', label: 'Patent number', kind: 'text', required: true, placeholder: 'e.g., 272455' },
  {
    key: 'patentApplicationStatus',
    label: 'Application status',
    kind: 'select',
    required: true,
    options: ['Granted', 'Published'],
  },
];

/** The post's IP protection code (NONE, PATENT_PENDING, PATENTED...), or "" when unset. */
export function ipProtectionOf(details: Readonly<Record<string, unknown>> | null | undefined): string {
  const raw = details?.['ipProtection'];
  return typeof raw === 'string' ? raw.trim().toUpperCase() : '';
}

/** True when the post's IP protection is Patented. */
export function isPatented(details: Readonly<Record<string, unknown>> | null | undefined): boolean {
  return ipProtectionOf(details) === 'PATENTED';
}

/**
 * True when a details record puts the post behind the NDA: the accessPolicy
 * half of isNdaGated in the server's post-visibility.ts (PUBLIC is open,
 * anything else present fails closed, absent is open); the post-type half is
 * the composer's showPatent.
 */
export function isNdaGatedDetails(details: Readonly<Record<string, unknown>> | null | undefined): boolean {
  if (!details || !Object.prototype.hasOwnProperty.call(details, 'accessPolicy')) return false;
  const v = typeof details['accessPolicy'] === 'string' ? details['accessPolicy'].trim().toLowerCase() : '';
  return v !== 'public';
}

/**
 * The owner's consent box on an NDA-gated post. The value saved under the key
 * is the wording version (IP_CONSENT_VERSION on the server); change both, and
 * the text, together, so owners are asked again.
 */
export const IP_CONSENT_KEY = 'ipPublicationConsent';
export const IP_CONSENT_VERSION = '2026-11-27';
export const IP_CONSENT_TEXT =
  'By submitting this form, I confirm that I am the owner or authorized representative of the invention/patent and consent to publication of the selected details on this website for commercialization and licensing enquiries. I understand that publishing technical details before filing a patent application may affect my ability to obtain patent protection.';
export const IP_INDEPENDENCE_NOTICE =
  'This platform is independent and is not affiliated with, endorsed by, or operated by the Intellectual Property Office of India. Patent information is provided by the listed owner and remains their responsibility.';

/** The collected patent record of a patented post, in register order. */
export function patentDetailsOf(
  details: Readonly<Record<string, unknown>> | null | undefined,
): { label: string; value: string }[] {
  if (!isPatented(details)) return [];
  return PATENT_DETAIL_FIELDS.map((field) => {
    const raw = details?.[field.key];
    return {
      label: field.label,
      value: typeof raw === 'string' ? raw.trim() : '',
    };
  }).filter((item) => item.value !== '');
}

/** The shared email/url regex for a plain email address ("hr@company.com"). */
export const isEmail = (value: string): boolean => /^[^\s@<>():;,]+@[^\s@<>():;,]+\.[a-z]{2,}$/i.test(value.trim());

/** The picks of a multi-select, as saved ("Tech lead, Funding" → ["Tech lead", "Funding"]). */
export function splitMulti(value: string): string[] {
  return value
    .split(',')
    .map((part) => part.trim())
    .filter((part, index, all) => part !== '' && all.indexOf(part) === index);
}

export const joinMulti = (picks: readonly string[]): string => picks.join(', ');

/** How a published post of this type is drawn in the feed. */
/** How the middle of a feed card is drawn (see PostCard): an info strip under the header, a strip with the button inside it, a stage stepper, three tiles, or a plain footer line. */
export type CardLayout = 'project' | 'strip' | 'stepper' | 'tiles' | 'footer';

export interface CardConfig {
  layout?: CardLayout;
  /** The field shown as the line under the author's name (their institution, company, host...). */
  sub?: string;
  /** The person-line of a project card: "Mentor: ...", "Guide: ...". */
  lead?: string;
  /** The field shown as the status badge next to the title. */
  badge?: string;
  /** Up to three headline facts, shown as tiles. */
  stats: readonly string[];
  /** Further facts, shown as a short list. */
  facts?: readonly string[];
  /** A date field shown as "Apply by ...". */
  deadline?: { key: string; label: string };
  /** The button: the first link field with a value wins. */
  cta?: readonly { key: string; label: string }[];
}

export interface TypeSchema {
  titleLabel: string;
  titlePlaceholder: string;
  /** The name of the schema, shown as "Active schema: ..." above the fields. */
  schemaName: string;
  /** One line about what this type is for. */
  blurb: string;
  fields: readonly FieldDef[];
  /**
   * The type's own long-form field that carries the post body when the shared
   * Description box is left empty (for example startup_idea's Problem
   * statement). Only set it where that field really is the post's main text:
   * the composer then uses it for the "little description" rule and sends it
   * as `body`, so one filled box is never rejected for an empty other one.
   */
  bodyField?: string;
  card: CardConfig;
}

const DOMAIN_OF: Record<string, PostDomainId> = {
  ug_stem_project: 'academic_research',
  pg_project: 'academic_research',
  thesis: 'academic_research',
  research_paper: 'academic_research',
  startup_idea: 'ventures_innovation',
  startup_venture: 'ventures_innovation',
  problem_statement: 'ventures_innovation',
  event: 'ventures_innovation',
  internship_opening: 'talent_opportunities',
  job_opening: 'talent_opportunities',
  freelance_gig: 'talent_opportunities',
  mentor_opportunity: 'talent_opportunities',
  hackathon: 'ecosystem_enablement',
  challenge_competition: 'ecosystem_enablement',
  funding_opportunity: 'ecosystem_enablement',
  lab_resource: 'ecosystem_enablement',
};

export function domainOfType(typeId: string): PostDomainId | null {
  return DOMAIN_OF[typeId] ?? null;
}

const WORK_MODE = ['On-site', 'Hybrid', 'Remote'] as const;

/**
 * Standard project fields (Phase 1). The seven project types share one set of
 * values for status, stage, IP protection and content access (the API checks
 * the same lists in post-visibility.ts). The stored values are the API's
 * codes; the cards show the labels.
 */
const PROJECT_LIFECYCLE_OPTIONS: readonly ChoiceOption[] = [
  { value: 'IN_PROGRESS', label: 'In progress', note: 'Work is going on.' },
  { value: 'ON_HOLD', label: 'On hold', note: 'Paused for now.' },
  { value: 'COMPLETED', label: 'Completed', note: 'Finished.' },
  { value: 'CANCELLED', label: 'Cancelled', note: 'Stopped for good.' },
];
const PROJECT_IP_OPTIONS: readonly ChoiceOption[] = [
  { value: 'NONE', label: 'None', note: 'No IP protection.' },
  { value: 'COPYRIGHT', label: 'Copyright', note: 'Text, code or designs are yours.' },
  { value: 'TRADE_SECRET', label: 'Trade secret', note: 'Know-how you keep private.' },
  { value: 'PATENT_PENDING', label: 'Patent pending', note: 'Ready for patent or already filed.' },
  { value: 'PATENTED', label: 'Patented', note: 'A patent has been granted.' },
  { value: 'OPEN_SOURCE', label: 'Open source', note: 'Open for anyone to build on.' },
];
const PROJECT_ACCESS_OPTIONS: readonly ChoiceOption[] = [
  { value: 'PUBLIC', label: 'Public', note: 'Anyone can read the details and files.' },
  { value: 'NDA_REQUIRED', label: 'NDA required', note: 'Details and files only after an approved NDA.' },
];
/** IP choices that usually go with an NDA: the composer suggests NDA required for them. */
export const IP_SUGGESTS_NDA: ReadonlySet<string> = new Set(['TRADE_SECRET', 'PATENT_PENDING', 'PATENTED']);
const PROJECT_STAGES: Readonly<Record<string, readonly string[]>> = {
  ug_stem_project: ['Idea', 'Development', 'Prototype', 'Testing', 'Completed'],
  pg_project: ['Research', 'Development', 'Analysis', 'Results', 'Completed'],
  thesis: ['Proposal', 'Research', 'Writing', 'Submitted', 'Completed'],
  research_paper: ['Research', 'Drafting', 'Submitted', 'Published'],
  startup_idea: ['Idea', 'Validation', 'Planning', 'Prototype'],
  startup_venture: ['Development', 'Alpha', 'Beta', 'Pilot', 'Launched'],
  problem_statement: ['Open', 'In Progress', 'Solution Proposed', 'Resolved'],
};

/** Status and stage: both dropdowns so they align side-by-side in the form grid. */
const PROJECT_STATUS_FIELDS = (typeId: string): readonly FieldDef[] => [
  { key: 'lifecycleStatus', label: 'Project status', kind: 'select', required: true, options: PROJECT_LIFECYCLE_OPTIONS },
  { key: 'projectStage', label: 'Project stage', kind: 'select', required: true, options: [...(PROJECT_STAGES[typeId] ?? [])] },
];
/** IP and access: both dropdowns so they align side-by-side below status and stage. */
const PROJECT_IP_FIELDS: readonly FieldDef[] = [
  { key: 'ipProtection', label: 'IP protection', kind: 'select', required: true, options: PROJECT_IP_OPTIONS },
  { key: 'accessPolicy', label: 'Content access', kind: 'select', required: true, options: PROJECT_ACCESS_OPTIONS },
];

export const PROJECT_TYPE_IDS: ReadonlySet<string> = new Set(Object.keys(PROJECT_STAGES));

/**
 * The 16 schemas, keyed by the frozen catalog code.
 *
 * Adding a field is a config edit, never a page edit: append one FieldDef to
 * that type's `fields` and the create form (TypeFields) and the post view pick
 * it up, with no new page and no special case in the markup. For example, to
 * give `hackathon` an application deadline for teams:
 *
 *   { key: 'teamsClose', label: 'Team applications close', kind: 'date' },
 *
 * A select is the same shape with `options: ['A', 'B']`. To show the field on
 * the feed card as well, add its key to that type's `card.stats` (a tile) or
 * `card.facts` (a labelled row); leave it out and it still appears in the
 * post view. The value travels in the post's `details`, so a plain field needs
 * no API change, and it becomes a required field only by `required: true`,
 * which is a Product decision.
 */
export const TYPE_SCHEMAS: Readonly<Record<string, TypeSchema>> = {
  ug_stem_project: {
    titleLabel: 'Project Title',
    titlePlaceholder: 'e.g., Low-Cost LoRa Sensor Nodes for Precision Farming',
    schemaName: 'STEM academic track',
    blurb: 'An undergraduate engineering build.',
    fields: [
      { key: 'institution', label: 'College / institution', kind: 'text', required: true, placeholder: 'e.g., IIT Patna, Dept. of Electrical Engineering' },
      { key: 'domain', label: 'Domain / subject area', kind: 'text', required: true, placeholder: 'e.g., Agriculture and drone systems' },
      { key: 'mentor', label: 'Faculty mentor', kind: 'text', personMode: 'single', required: false, placeholder: 'Search or add a person' },
      {
        key: 'teamMembers',
        label: 'Team members',
        kind: 'text',
        personMode: 'list',
        wide: true,
        placeholder: 'e.g., Rohan Sharma (Mechatronics), Vikram Malhotra (Firmware)',
        hint: 'Leave blank for a solo project.',
      },
      ...PROJECT_STATUS_FIELDS('ug_stem_project'),
      ...PROJECT_IP_FIELDS,
    ],
    card: {
      layout: 'project',
      sub: 'institution',
      lead: 'mentor',
      badge: 'ipProtection',
      stats: ['institution', 'mentor', 'projectStage'],
      facts: ['domain'],
      cta: [],
    },
  },
  pg_project: {
    titleLabel: 'Project Title',
    titlePlaceholder: 'e.g., Adaptive Battery Management System',
    schemaName: 'Postgraduate research track',
    blurb: 'Advanced postgraduate engineering work.',
    fields: [
      { key: 'institution', label: 'University / institution', kind: 'text', required: true, placeholder: 'e.g., IISc Bengaluru' },
      { key: 'specialisation', label: 'Specialisation', kind: 'text', required: true, placeholder: 'e.g., VLSI, power electronics' },
      { key: 'guide', label: 'Thesis guide', kind: 'text', personMode: 'single', required: true, placeholder: 'Search or add a person' },
      {
        key: 'teamMembers',
        label: 'Team members',
        kind: 'text',
        personMode: 'list',
        wide: true,
        placeholder: 'e.g., Priya Nair (Simulation), Arjun Mehta (Firmware)',
        hint: 'Leave blank for a solo project.',
      },
      ...PROJECT_STATUS_FIELDS('pg_project'),
      ...PROJECT_IP_FIELDS,
      { key: 'results', label: 'Benchmarks / results link', kind: 'url', wide: true, placeholder: 'Link to benchmarks, data logs or a results folder' },
    ],
    card: {
      layout: 'project',
      sub: 'institution',
      lead: 'guide',
      badge: 'projectStage',
      stats: ['specialisation', 'guide', 'institution'],
      cta: [{ key: 'results', label: 'View results' }],
    },
  },
  thesis: {
    titleLabel: 'Thesis Title',
    titlePlaceholder: 'e.g., A Study on Thin-Film Solar Efficiency',
    schemaName: 'Thesis registry',
    blurb: 'A master’s or doctoral dissertation.',
    fields: [
      { key: 'university', label: 'University', kind: 'text', required: true, placeholder: 'Accredited institution' },
      { key: 'degree', label: 'Degree', kind: 'select', required: true, options: ['Master’s', 'Doctoral (PhD)'] },
      { key: 'supervisor', label: 'Supervisor', kind: 'text', personMode: 'single', required: true, placeholder: 'Search or add a person' },
      { key: 'defenceDate', label: 'Defence date (viva voce)', kind: 'date', required: true },
      { key: 'field', label: 'Field of study', kind: 'text', placeholder: 'e.g., Materials science' },
      { key: 'archive', label: 'DOI / archive link', kind: 'url', required: true, wide: true, placeholder: 'Shodhganga or DOI link' },
      ...PROJECT_STATUS_FIELDS('thesis'),
      ...PROJECT_IP_FIELDS,
    ],
    card: {
      layout: 'project',
      sub: 'university',
      lead: 'supervisor',
      badge: 'degree',
      stats: ['university', 'supervisor', 'defenceDate'],
      facts: ['field'],
      cta: [{ key: 'archive', label: 'Read thesis' }],
    },
  },
  research_paper: {
    titleLabel: 'Paper Title',
    titlePlaceholder: 'e.g., Multispectral Crop Health Detection',
    schemaName: 'Publication record',
    blurb: 'A paper or reproducible study.',
    fields: [
      { key: 'venue', label: 'Publication venue', kind: 'text', required: true, placeholder: 'Journal or conference name' },
      ...PROJECT_STATUS_FIELDS('research_paper'),
      ...PROJECT_IP_FIELDS,
      { key: 'coauthors', label: 'Co-authors', kind: 'text', personMode: 'list', required: true, wide: true, placeholder: 'Search or add people' },
      { key: 'area', label: 'Research area', kind: 'text', placeholder: 'e.g., Precision agriculture' },
      { key: 'doi', label: 'DOI / paper link', kind: 'url', placeholder: 'https://doi.org/...' },
    ],
    card: {
      layout: 'strip',
      sub: 'venue',
      lead: 'coauthors',
      badge: 'projectStage',
      stats: ['venue', 'area', 'coauthors'],
      cta: [{ key: 'doi', label: 'Read paper' }],
    },
  },
  startup_idea: {
    titleLabel: 'Startup Idea Title',
    titlePlaceholder: 'e.g., AgroSense Robotics',
    schemaName: 'Startup concept',
    blurb: 'An early startup idea.',
    bodyField: 'problem',
    fields: [
      ...PROJECT_STATUS_FIELDS('startup_idea'),
      ...PROJECT_IP_FIELDS,
      {
        key: 'lookingFor',
        label: 'Looking for',
        kind: 'select',
        multiple: true,
        required: true,
        options: ['Tech lead', 'Design lead', 'Operations lead', 'Domain mentor', 'Funding'],
        hint: 'Pick one or more.',
      },
      { key: 'problem', label: 'Problem statement', kind: 'textarea', required: true, wide: true, placeholder: 'Who has the problem, and how big is it?' },
      { key: 'market', label: 'Target market', kind: 'text', required: true, placeholder: 'Customer and market size' },
      { key: 'location', label: 'Location', kind: 'text', placeholder: 'e.g., Bengaluru' },
    ],
    card: {
      layout: 'stepper', sub: 'location', badge: 'projectStage', stats: ['lookingFor', 'market', 'location']
    },
  },
  startup_venture: {
    titleLabel: 'Venture Name',
    titlePlaceholder: 'e.g., AgroSense Robotics Pvt. Ltd.',
    schemaName: 'Incorporated venture',
    blurb: 'A registered or incubated startup.',
    fields: [
      ...PROJECT_STATUS_FIELDS('startup_venture'),
      ...PROJECT_IP_FIELDS,
      { key: 'funding', label: 'Funding stage', kind: 'select', options: ['Bootstrapped', 'Pre-seed', 'Seed', 'Series A or later'] },
      { key: 'team', label: 'Team size', kind: 'number', required: true, min: 1, placeholder: 'e.g., 6' },
      { key: 'location', label: 'Location', kind: 'text', required: true, placeholder: 'e.g., Chennai' },
      { key: 'incubator', label: 'Incubator / host', kind: 'text', placeholder: 'e.g., SINE, C-CAMP (if any)' },
      { key: 'deck', label: 'Pitch deck link', kind: 'url', wide: true, placeholder: 'Link to your pitch deck PDF' },
    ],
    card: {
      layout: 'stepper',
      sub: 'location',
      badge: 'projectStage',
      stats: ['funding', 'team', 'location'],
      facts: ['incubator'],
      cta: [{ key: 'deck', label: 'View pitch deck' }],
    },
  },
  problem_statement: {
    titleLabel: 'Problem Statement Title',
    titlePlaceholder: 'e.g., Low-Cost Water Quality Sensing',
    schemaName: 'Industry problem brief',
    blurb: 'An open challenge for student teams.',
    fields: [
      { key: 'sponsor', label: 'Industry sponsor', kind: 'text', required: true, placeholder: 'Company or PSU' },
      { key: 'domain', label: 'Domain', kind: 'text', placeholder: 'e.g., Water and sanitation' },
      { key: 'constraints', label: 'Technical constraints', kind: 'textarea', required: true, wide: true, placeholder: 'Weight, power, materials, budget...' },
      { key: 'criteria', label: 'Evaluation criteria', kind: 'textarea', required: true, wide: true, placeholder: 'How will submissions be judged?' },
      { key: 'bounty', label: 'Commercial bounty', kind: 'text', prefix: '₹', placeholder: 'e.g., 2,00,000 proof-of-concept pool' },
      { key: 'deadline', label: 'Submission deadline', kind: 'date' },
      ...PROJECT_STATUS_FIELDS('problem_statement'),
      ...PROJECT_IP_FIELDS,
    ],
    card: {
      layout: 'tiles',
      sub: 'sponsor',
      badge: 'domain',
      stats: ['sponsor', 'bounty', 'deadline'],
      deadline: { key: 'deadline', label: 'Submit by' },
    },
  },
  event: {
    titleLabel: 'Event Title',
    titlePlaceholder: 'e.g., AgriTech Demo Day 2026',
    schemaName: 'Venture & innovation event',
    blurb: 'A demo day, summit or meetup.',
    fields: [
      { key: 'organiser', label: 'Organising college / body', kind: 'text', required: true, placeholder: 'Verified host', section: 'Event' },
      { key: 'eventType', label: 'Event type', kind: 'select', required: true, options: ['Demo Day', 'Pitch Event', 'Summit / Conference', 'Workshop', 'Networking Meetup', 'Investor Meetup'] },
      { key: 'startDate', label: 'Starts', kind: 'datetime', required: true, section: 'When and where' },
      { key: 'endDate', label: 'Ends', kind: 'datetime' },
      { key: 'mode', label: 'Mode', kind: 'select', required: true, options: ['On-site', 'Online', 'Hybrid'] },
      { key: 'venue', label: 'Venue / city', kind: 'text', placeholder: 'e.g., IIT Madras' },
      { key: 'mapLink', label: 'Map location', kind: 'map', wide: true },
      { key: 'agenda', label: 'Agenda', kind: 'textarea', required: true, wide: true, placeholder: 'Schedule, sessions and what attendees will do', section: 'Programme' },
      { key: 'speakers', label: 'Speakers / guests', kind: 'text', wide: true, placeholder: 'e.g., founders, investors, domain experts' },
      { key: 'entryFee', label: 'Entry fee', kind: 'text', prefix: '₹', placeholder: 'Leave blank for a free event', section: 'Registration' },
      { key: 'seats', label: 'Seats', kind: 'number', min: 1, placeholder: 'e.g., 200' },
      { key: 'registerBy', label: 'Register by', kind: 'date' },
      { key: 'registerLink', label: 'Registration link', kind: 'url', required: true, placeholder: 'Link to the registration page' },
    ],
    card: {
      layout: 'strip',
      sub: 'organiser',
      badge: 'mode',
      stats: ['eventType', 'startDate', 'venue'],
      facts: ['organiser', 'mode', 'speakers', 'entryFee'],
      deadline: { key: 'registerBy', label: 'Register by' },
      cta: [{ key: 'registerLink', label: 'Register' }],
    },
  },
  internship_opening: {
    titleLabel: 'Internship Role',
    titlePlaceholder: 'e.g., EV Battery Management Intern',
    schemaName: 'Paid internship',
    blurb: 'An internship opening.',
    fields: [
      { key: 'company', label: 'Company', kind: 'text', required: true, placeholder: 'Registered company name' },
      { key: 'duration', label: 'Duration', kind: 'select', required: true, options: ['2 months', '3 months', '4 months', '5 months', '6 months'] },
      {
        key: 'stipend',
        label: 'Monthly stipend',
        kind: 'text',
        required: true,
        prefix: '₹',
        placeholder: 'e.g., 15,000 or 10,000 – 20,000',
        hint: 'A fixed amount or a range per month.',
      },
      { key: 'workMode', label: 'Work mode', kind: 'select', required: true, options: WORK_MODE },
      { key: 'location', label: 'Location', kind: 'text', placeholder: 'e.g., Bengaluru' },
      { key: 'skills', label: 'Required skills', kind: 'text', required: true, placeholder: 'e.g., STM32, CAN bus, ROS2' },
      { key: 'applyBy', label: 'Apply by', kind: 'date' },
      {
        key: 'applyLink',
        label: 'Application link or email',
        kind: 'url',
        acceptsEmail: true,
        placeholder: 'https://… or careers@company.com',
      },
    ],
    card: {
      layout: 'tiles',
      sub: 'company',
      badge: 'workMode',
      stats: ['stipend', 'duration', 'location'],
      facts: ['company', 'skills'],
      deadline: { key: 'applyBy', label: 'Apply by' },
      cta: [{ key: 'applyLink', label: 'Apply now' }],
    },
  },
  job_opening: {
    titleLabel: 'Job Title',
    titlePlaceholder: 'e.g., Junior Robotics Engineer',
    schemaName: 'Full-time role',
    blurb: 'A full-time role.',
    fields: [
      { key: 'company', label: 'Company', kind: 'text', required: true, placeholder: 'Registered company name' },
      { key: 'department', label: 'Department / team', kind: 'text', required: true, placeholder: 'e.g., Hardware, Systems, AI' },
      { key: 'experience', label: 'Experience', kind: 'select', required: true, options: ['Fresher (0–1 year)', '1–3 years', '3–5 years', '5+ years'] },
      { key: 'employment', label: 'Employment type', kind: 'select', required: true, options: ['Full-time', 'Part-time', 'Contract'] },
      { key: 'workMode', label: 'Work mode', kind: 'select', required: true, options: WORK_MODE },
      { key: 'salary', label: 'Salary range per year', kind: 'text', prefix: '₹', placeholder: 'e.g., 6 – 9 lakh' },
      { key: 'location', label: 'Location', kind: 'text', placeholder: 'e.g., Hyderabad' },
      { key: 'applyBy', label: 'Apply by', kind: 'date' },
      {
        key: 'applyLink',
        label: 'Application link or email',
        kind: 'url',
        acceptsEmail: true,
        wide: true,
        placeholder: 'https://… or careers@company.com',
      },
    ],
    card: {
      layout: 'strip',
      sub: 'company',
      badge: 'employment',
      stats: ['salary', 'experience', 'workMode'],
      facts: ['company', 'department', 'location'],
      deadline: { key: 'applyBy', label: 'Apply by' },
      cta: [{ key: 'applyLink', label: 'Apply now' }],
    },
  },
  freelance_gig: {
    titleLabel: 'Freelance Gig Title',
    titlePlaceholder: 'e.g., Drone Telemetry Dashboard',
    schemaName: 'Technical gig',
    blurb: 'A short, paid technical gig.',
    bodyField: 'scope',
    fields: [
      { key: 'scope', label: 'Scope of work', kind: 'textarea', required: true, wide: true, placeholder: 'Milestones and how you will accept the work' },
      { key: 'deliverables', label: 'Deliverables', kind: 'text', required: true, wide: true, placeholder: 'e.g., CAD, STEP and Gerber files' },
      { key: 'budget', label: 'Budget', kind: 'number', required: true, prefix: '₹', min: 1, placeholder: 'Total amount' },
      { key: 'timeline', label: 'Timeline', kind: 'select', required: true, options: ['Under 1 week', '1–2 weeks', '2–4 weeks', '1–2 months', '2+ months'] },
      { key: 'paymentTerms', label: 'Payment terms', kind: 'select', options: ['Milestone based', 'On delivery', 'Hourly'] },
      { key: 'skills', label: 'Skills needed', kind: 'text', placeholder: 'e.g., KiCad, firmware' },
      { key: 'applyBy', label: 'Apply by', kind: 'date' },
      { key: 'applyLink', label: 'Application link', kind: 'url', placeholder: 'Where to apply' },
    ],
    card: {
      layout: 'footer',
      sub: 'skills',
      badge: 'paymentTerms',
      stats: ['budget', 'timeline', 'skills'],
      facts: ['deliverables'],
      deadline: { key: 'applyBy', label: 'Apply by' },
      cta: [{ key: 'applyLink', label: 'Apply for this gig' }],
    },
  },
  mentor_opportunity: {
    titleLabel: 'Mentorship Title',
    titlePlaceholder: 'e.g., Robotics Career Mentorship',
    schemaName: 'Mentor advisory',
    blurb: 'Guidance from a mentor.',
    fields: [
      { key: 'expertise', label: 'Domain expertise', kind: 'text', required: true, placeholder: 'e.g., Quantum cryptography' },
      { key: 'availability', label: 'Availability', kind: 'select', required: true, options: ['Weekly (45 min)', 'Bi-weekly (45 min)', 'Monthly (60 min)', 'On request'] },
      { key: 'mode', label: 'Mode', kind: 'select', required: true, options: ['Online', 'In person', 'Online or in person'] },
      { key: 'cohort', label: 'Mentees at a time', kind: 'number', min: 1, placeholder: 'e.g., 3' },
      { key: 'experience', label: 'Experience', kind: 'text', wide: true, placeholder: 'Years of experience and past advisories' },
      { key: 'applyLink', label: 'Booking or contact link', kind: 'url', wide: true, placeholder: 'Where to request a slot' },
    ],
    card: {
      layout: 'footer',
      sub: 'expertise',
      badge: 'mode',
      stats: ['expertise', 'availability', 'cohort'],
      facts: ['experience'],
      cta: [{ key: 'applyLink', label: 'Request mentorship' }],
    },
  },
  hackathon: {
    titleLabel: 'Hackathon Title',
    titlePlaceholder: 'e.g., National AgriTech Hackathon 2026',
    schemaName: 'National hackathon',
    blurb: 'A hosted build sprint.',
    fields: [
      { key: 'organiser', label: 'Organising college / body', kind: 'text', required: true, wide: true, placeholder: 'Verified host' },
      { key: 'startDate', label: 'Starts', kind: 'datetime', required: true },
      { key: 'endDate', label: 'Ends', kind: 'datetime', required: true },
      { key: 'mode', label: 'Mode', kind: 'select', required: true, options: ['On-site', 'Online', 'Hybrid'] },
      { key: 'venue', label: 'Venue / city', kind: 'text', placeholder: 'e.g., IIT Madras' },
      { key: 'mapLink', label: 'Map location', kind: 'map', wide: true },
      { key: 'tracks', label: 'Tracks', kind: 'text', required: true, wide: true, placeholder: 'e.g., Hardware, defence, healthtech' },
      { key: 'teamSize', label: 'Team size', kind: 'text', placeholder: 'e.g., 2–4 members' },
      { key: 'prize', label: 'Prize pool', kind: 'text', prefix: '₹', placeholder: 'e.g., 5,00,000' },
      { key: 'registerBy', label: 'Register by', kind: 'date' },
      { key: 'registerLink', label: 'Registration link', kind: 'url', required: true, wide: true, placeholder: 'Link to the registration page' },
    ],
    card: {
      layout: 'strip',
      sub: 'organiser',
      badge: 'mode',
      stats: ['prize', 'startDate', 'teamSize'],
      facts: ['organiser', 'venue', 'tracks'],
      deadline: { key: 'registerBy', label: 'Register by' },
      cta: [{ key: 'registerLink', label: 'Register' }],
    },
  },
  challenge_competition: {
    titleLabel: 'Competition Title',
    titlePlaceholder: 'e.g., Smart Mobility Design Challenge',
    schemaName: 'Grand competition',
    blurb: 'A staged competition.',
    fields: [
      { key: 'host', label: 'Host body', kind: 'text', required: true, placeholder: 'Government, defence or consortium' },
      { key: 'reward', label: 'Reward pool', kind: 'text', required: true, prefix: '₹', placeholder: 'Cash and incubation guarantees' },
      { key: 'stage1', label: 'Stage 1 deadline', kind: 'date', required: true },
      { key: 'finalDate', label: 'Final / result date', kind: 'date' },
      { key: 'eligibility', label: 'Who can enter', kind: 'text', wide: true, placeholder: 'e.g., UG and PG engineering students' },
      { key: 'briefs', label: 'Problem briefs link', kind: 'url', placeholder: 'Link to the briefs' },
      { key: 'registerLink', label: 'Registration link', kind: 'url', placeholder: 'Where to register' },
    ],
    card: {
      layout: 'strip',
      sub: 'host',
      badge: 'eligibility',
      stats: ['reward', 'stage1', 'host'],
      facts: ['finalDate'],
      deadline: { key: 'stage1', label: 'Stage 1 closes' },
      cta: [
        { key: 'registerLink', label: 'Register' },
        { key: 'briefs', label: 'View briefs' },
      ],
    },
  },
  funding_opportunity: {
    titleLabel: 'Funding Program Title',
    titlePlaceholder: 'e.g., Atal New India Challenge',
    schemaName: 'Funding call',
    blurb: 'A grant or fellowship.',
    fields: [
      { key: 'entity', label: 'Disbursing entity', kind: 'text', required: true, placeholder: 'e.g., DBT, DST, MeitY' },
      { key: 'fundingType', label: 'Funding type', kind: 'select', required: true, options: ['Grant', 'Fellowship', 'Seed equity', 'Loan'] },
      { key: 'grantSize', label: 'Grant size', kind: 'text', required: true, prefix: '₹', placeholder: 'e.g., 10 – 50 lakh' },
      { key: 'deadline', label: 'Application deadline', kind: 'date', required: true },
      { key: 'eligibility', label: 'Eligibility', kind: 'text', required: true, wide: true, placeholder: 'Student PI, MSME, startup age...' },
      { key: 'applyLink', label: 'Application link', kind: 'url', wide: true, placeholder: 'Where to apply' },
    ],
    card: {
      layout: 'strip',
      sub: 'entity',
      badge: 'fundingType',
      stats: ['grantSize', 'deadline', 'entity'],
      facts: ['eligibility'],
      deadline: { key: 'deadline', label: 'Apply by' },
      cta: [{ key: 'applyLink', label: 'Apply for funding' }],
    },
  },
  lab_resource: {
    titleLabel: 'Lab / Resource Name',
    titlePlaceholder: 'e.g., PCB Prototyping Lab',
    schemaName: 'Shared lab slot',
    blurb: 'Shared lab equipment.',
    fields: [
      { key: 'institute', label: 'Hosting institute', kind: 'text', required: true, placeholder: 'College and central facility', section: 'Facility' },
      { key: 'equipment', label: 'Equipment', kind: 'text', required: true, placeholder: 'Make, model and sensitivity' },
      { key: 'location', label: 'Address', kind: 'text', placeholder: 'e.g., Block C, IIT Madras, Chennai' },
      { key: 'gpsLink', label: 'Map location', kind: 'map' },
      { key: 'booking', label: 'Booking terms', kind: 'select', required: true, options: ['Operator-assisted', 'Self-service'], section: 'Booking' },
      { key: 'fee', label: 'Slot fee', kind: 'text', prefix: '₹', placeholder: 'e.g., 500 per hour (student rate)' },
      { key: 'availability', label: 'Availability', kind: 'availability', wide: true },
      { key: 'bookLink', label: 'Booking link', kind: 'url', wide: true, placeholder: 'Where to book a slot' },
    ],
    card: {
      layout: 'tiles',
      sub: 'institute',
      badge: 'booking',
      stats: ['fee', 'availability', 'location'],
      facts: ['equipment', 'institute'],
      cta: [
        { key: 'bookLink', label: 'Book a slot' },
        { key: 'gpsLink', label: 'View on map' },
      ],
    },
  },
};

/** Unknown or future types get the title and Description only, never invented fields. */
const GENERIC_SCHEMA: TypeSchema = {
  titleLabel: 'Title',
  titlePlaceholder: 'Give your post a title',
  schemaName: 'General post',
  blurb: 'A simple post.',
  fields: [],
  card: { stats: [] },
};

/** The 16 type ids in catalog order; a type's number in the feed ("Type 7: ...") is its place here. */
export const TYPE_ORDER: readonly string[] = Object.keys(TYPE_SCHEMAS);

/** One field of a post as it should read on a card (dates, money and choices formatted), or '' when it is empty. */
export function fieldText(typeId: string, details: Readonly<Record<string, unknown>> | null | undefined, key: string): string {
  const def = TYPE_SCHEMAS[typeId]?.fields.find((f) => f.key === key);
  const raw = details?.[key];
  if (!def || typeof raw !== 'string' || raw.trim() === '') return '';
  return displayValue(def, raw.trim());
}

/**
 * The institutions' Announcement (Institution Workspace step 4): a title and a
 * description, nothing else. Kept out of TYPE_SCHEMAS so the 15 universal
 * types keep their numbers.
 */
const ANNOUNCEMENT_SCHEMA: TypeSchema = {
  titleLabel: 'Announcement title',
  titlePlaceholder: 'e.g., Semester results are out',
  schemaName: 'Announcement',
  blurb: 'Official communication from your institution.',
  fields: [],
  card: { stats: [] },
};

export function schemaFor(typeId: string): TypeSchema {
  if (typeId === 'announcement') return ANNOUNCEMENT_SCHEMA;
  return TYPE_SCHEMAS[typeId] ?? GENERIC_SCHEMA;
}

/**
 * The type's own field that can stand in for the shared Description, or null
 * when the type has no long-form field of its own.
 */
export function bodyFieldFor(typeId: string): string | null {
  return TYPE_SCHEMAS[typeId]?.bodyField ?? null;
}

export const isChoiceOptions = (
  options: FieldDef['options'],
): options is readonly ChoiceOption[] => Boolean(options && options.length > 0 && typeof options[0] !== 'string');

/** Plain string options of a select field. */
export function selectOptions(field: FieldDef): readonly string[] {
  return field.options && !isChoiceOptions(field.options) ? (field.options as readonly string[]) : [];
}

export type DetailErrors = Record<string, string>;

/**
 * What a post of this type is still missing before it can be published: every
 * required field that is empty, and any number or link that is not valid.
 * Saving a draft never calls this.
 */
export function detailErrors(typeId: string, values: Readonly<Record<string, string>>): DetailErrors {
  const errors: DetailErrors = {};
  for (const field of schemaFor(typeId).fields) {
    const raw = (values[field.key] ?? '').trim();
    if (field.personMode) {
      if (field.required && parsePersonEntries(raw).length === 0) {
        errors[field.key] = `${field.label} is required to publish.`;
      }
      continue;
    }
    if (!raw) {
      if (field.required) errors[field.key] = `${field.label} is required to publish.`;
      continue;
    }
    if (field.kind === 'number') {
      const n = Number(raw);
      if (!Number.isFinite(n)) errors[field.key] = `${field.label} must be a number.`;
      else if (field.min !== undefined && n < field.min) {
        errors[field.key] = `${field.label} must be at least ${field.min.toLocaleString('en-IN')}.`;
      }
    } else if (field.kind === 'datetime' && !DATETIME.test(raw)) {
      errors[field.key] = `${field.label} must be a date.`;
    } else if (field.kind === 'map' && !/^https?:\/\/\S+\.\S+/i.test(raw)) {
      errors[field.key] = `${field.label} must be a map link starting with https://.`;
    } else if (field.kind === 'url' && !/^https?:\/\/\S+\.\S+/i.test(raw)) {
      if (!(field.acceptsEmail && isEmail(raw))) {
        errors[field.key] = field.acceptsEmail
          ? `${field.label} must be a full link (https://…) or an email address.`
          : `${field.label} must be a full link starting with http:// or https://.`;
      }
    }
  }
  // An event cannot end before it starts (same day is fine: times are optional).
  const starts = (values.startDate ?? '').trim();
  const ends = (values.endDate ?? '').trim();
  const endsEarlier = ends.slice(0, 10) < starts.slice(0, 10) || (ends.length > 10 && starts.length > 10 && ends < starts);
  if (starts && ends && !errors.startDate && !errors.endDate && endsEarlier) {
    if (schemaFor(typeId).fields.some((f) => f.key === 'endDate')) errors.endDate = 'Ends must be after Starts.';
  }
  return errors;
}

/** A date, with an optional time: "2027-01-10" or "2027-01-10T10:00". */
const DATETIME = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/;

/** The non-empty values of a type's fields, ready for the post's `details`. */
export function detailsFromValues(typeId: string, values: Readonly<Record<string, string>>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const field of schemaFor(typeId).fields) {
    const raw = (values[field.key] ?? '').trim();
    if (raw) out[field.key] = raw;
  }
  return out;
}

/* -------------------------------------------------------------------- *
 * Reading a published post back: how its details are shown.
 * -------------------------------------------------------------------- */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-11-06" as "6 Nov 2026"; anything else is shown as typed. */
export function formatDate(raw: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!match) return raw;
  const month = MONTHS[Number(match[2]) - 1];
  return month ? `${Number(match[3])} ${month} ${match[1]}` : raw;
}

/** "2027-01-10T14:30" as "10 Jan 2027, 2:30 PM"; a date alone as formatDate. */
export function formatDateTime(raw: string): string {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/.exec(raw);
  if (!match) return formatDate(raw);
  const hours = Number(match[2]);
  const time = `${hours % 12 || 12}:${match[3]} ${hours < 12 ? 'AM' : 'PM'}`;
  return `${formatDate(match[1])}, ${time}`;
}

/** One value as the card shows it: dates formatted, money with its sign, links by host. */
export function displayValue(field: FieldDef, raw: string): string {
  const value = raw.trim();
  if (!value) return '';
  if (field.personMode) return personNames(value);
  if (field.kind === 'date') return formatDate(value);
  if (field.kind === 'datetime') return formatDateTime(value);
  if (field.kind === 'map') return /^https?:\/\//i.test(value) ? 'Open in Maps' : '';
  if (field.kind === 'number' && field.prefix) {
    const n = Number(value);
    return Number.isFinite(n) ? `${field.prefix}${n.toLocaleString('en-IN')}` : value;
  }
  if (field.prefix && field.kind === 'text') {
    // A bare amount ("35000") reads as money ("₹35,000"); a range or words stay as typed.
    const shown = /^\d+$/.test(value) ? Number(value).toLocaleString('en-IN') : value;
    if (field.key === 'stipend' && /^(0|nil|none)$/i.test(shown.replace(/^₹\s*/, '').trim())) {
      return 'Unpaid';
    }
    return shown.startsWith(field.prefix) ? shown : `${field.prefix}${shown}`;
  }
  // A choice (or select with ChoiceOption[]) stores a code ("PATENT_PENDING", "ON_HOLD"); readers see its label.
  if ((field.kind === 'choice' || field.kind === 'select') && field.options) {
    const option = (field.options as readonly (string | ChoiceOption)[]).find(
      (o): o is ChoiceOption => typeof o === 'object' && o.value === value,
    );
    if (option) return option.label;
  }
  if (field.kind === 'url' && field.acceptsEmail && isEmail(value)) return value;
  if (field.kind === 'url') {
    try {
      return new URL(value).host.replace(/^www\./, '');
    } catch {
      return value;
    }
  }
  return value;
}

export interface CardFact {
  key: string;
  label: string;
  value: string;
  /** A map location: the card shows the value as a link to it. */
  href?: string;
}

export interface CardView {
  /** The line under the author's name, when the author filled it in. */
  sub: string | null;
  /** The person-line ("Faculty mentor: ..."), for project cards. */
  lead: CardFact | null;
  badge: string | null;
  /** The label of the field the badge shows ("Employment type"), for places that show it with its name. */
  badgeLabel: string | null;
  stats: CardFact[];
  facts: CardFact[];
  deadline: { label: string; value: string; past: boolean } | null;
  cta: { label: string; href: string } | null;
  layout: CardLayout;
  /** For the stepper layout: every stage in order, and the one the post is at. */
  steps: { options: string[]; current: number } | null;
}

/** Detail keys that may carry a post's collaborators, in the order they are read. */
export const TEAM_MEMBER_KEYS = ['teamMembers', 'coauthors', 'founders', 'collaborators', 'members'] as const;

/** Detail keys that hold exactly one person. */
export const SINGLE_PERSON_KEYS = ['mentor', 'guide', 'supervisor'] as const;
export const PERSON_FIELD_KEYS = [...TEAM_MEMBER_KEYS, ...SINGLE_PERSON_KEYS] as const;

/** A person stored in a post's JSON-list field. */
export interface PersonEntry {
  userId?: string;
  name: string;
  username?: string;
  organisation?: string;
  role?: string;
  email?: string;
}

/** A collaborator as shown in the post-author drawer. */
export interface TeamMember extends PersonEntry {
  role: string;
}

function stringProperty(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

/** JSON person entries or a legacy plain-text list ("A (Role), B"). */
export function parsePersonEntries(raw: unknown): PersonEntry[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  const value = raw.trim();
  if (value.startsWith('[')) {
    try {
      const parsed: unknown = JSON.parse(value);
      if (!Array.isArray(parsed)) return [];
      return parsed.flatMap((item): PersonEntry[] => {
        if (!item || typeof item !== 'object') return [];
        const record = item as Record<string, unknown>;
        const name = stringProperty(record, 'name');
        if (!name) return [];
        return [{
          userId: stringProperty(record, 'userId'),
          name,
          username: stringProperty(record, 'username'),
          organisation: stringProperty(record, 'organisation'),
          role: stringProperty(record, 'role'),
          email: stringProperty(record, 'email'),
        }];
      });
    } catch {
      return [];
    }
  }
  return value
    .split(/,(?![^()]*\))/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const match = part.match(/^(.*?)\s*[（(]\s*([^)）]+)\s*[)）]\s*$/);
      return { name: (match?.[1] ?? part).trim() || part, role: match?.[2]?.trim() };
    });
}

/** Serialize people, keeping platform and outside-person records distinct. */
export function serializePersonEntries(entries: readonly PersonEntry[]): string {
  if (entries.length === 0) return '';
  return JSON.stringify(entries.map((entry) => entry.userId
    ? { userId: entry.userId, name: entry.name, username: entry.username }
    : Object.fromEntries(Object.entries({
        name: entry.name,
        organisation: entry.organisation,
        role: entry.role,
        email: entry.email,
      }).filter(([, value]) => value))));
}

/** Names for card labels and badges; never expose raw JSON. */
export function personNames(raw: unknown): string {
  return parsePersonEntries(raw).map((entry) => entry.name).join(', ');
}

/**
 * Splits a saved list ("Rohan Sharma (Mechatronics, IIT Patna), Vikram
 * Malhotra") into the drawer's member cards. A comma inside "(Role)" belongs
 * to the role; a name saved without a role is shown as a team member.
 */
export function splitTeamMembers(raw: string): TeamMember[] {
  return parsePersonEntries(raw).map((entry) => ({
    name: entry.name,
    role: entry.role ?? 'Team member',
    username: entry.username,
    organisation: entry.organisation,
  }));
}

/**
 * The collaborators one published post carries — the "Team members" of a
 * project, the "Co-authors" of a paper — or none, so the author & team panel
 * shows a team section only when the post actually has a team.
 */
export function teamMembersOf(details: Readonly<Record<string, unknown>> | null | undefined): TeamMember[] {
  for (const key of TEAM_MEMBER_KEYS) {
    const raw = details?.[key];
    if (typeof raw === 'string' && raw.trim() !== '') return splitTeamMembers(raw);
  }
  return [];
}

/** Everything a feed card needs for one published post, from its type and details. */
export function cardView(typeId: string, details: Readonly<Record<string, unknown>> | null | undefined, today: Date = new Date()): CardView {
  const schema = schemaFor(typeId);
  const byKey = new Map(schema.fields.map((f) => [f.key, f]));
  const text = (key: string): string => {
    const value = details?.[key];
    return typeof value === 'string' ? value.trim() : '';
  };
  const fact = (key: string): CardFact | null => {
    const def = byKey.get(key);
    const raw = text(key);
    if (!def || !raw) return null;
    const value = displayValue(def, raw);
    if (!value) return null;
    return def.kind === 'map' ? { key, label: def.label, value, href: raw } : { key, label: def.label, value };
  };
  const list = (keys: readonly string[] | undefined): CardFact[] =>
    (keys ?? []).map(fact).filter((f): f is CardFact => f !== null);

  const badgeDef = schema.card.badge ? byKey.get(schema.card.badge) : undefined;
  const badgeRaw = schema.card.badge ? text(schema.card.badge) : '';

  let deadline: CardView['deadline'] = null;
  if (schema.card.deadline) {
    const raw = text(schema.card.deadline.key);
    const parsed = /^(\d{4})-(\d{2})-(\d{2})$/.test(raw) ? new Date(`${raw}T23:59:59`) : null;
    if (raw) {
      deadline = {
        label: schema.card.deadline.label,
        value: formatDate(raw),
        past: parsed !== null && parsed.getTime() < today.getTime(),
      };
    }
  }

  let cta: CardView['cta'] = null;
  let ctaKey: string | null = null;
  for (const option of schema.card.cta ?? []) {
    const raw = text(option.key);
    if (/^https?:\/\//i.test(raw)) {
      cta = { label: option.label, href: raw };
      ctaKey = option.key;
      break;
    }
    // "Application link or email": an email becomes a mail link.
    if (byKey.get(option.key)?.acceptsEmail && isEmail(raw)) {
      cta = { label: 'Apply by email', href: `mailto:${raw}` };
      ctaKey = option.key;
      break;
    }
  }

  // Stat tiles and the fact list never repeat each other, the badge, or a
  // field that already has its own slot on the post (sub, lead, deadline, CTA,
  // body, team panel).
  const stats = list(schema.card.stats).slice(0, 3);
  const shown = new Set<string>(stats.map((s) => s.key));
  if (schema.card.badge) shown.add(schema.card.badge);
  if (schema.card.sub) shown.add(schema.card.sub);
  if (schema.card.lead) shown.add(schema.card.lead);
  if (schema.card.deadline) shown.add(schema.card.deadline.key);
  // Only the CTA that actually renders is spoken for: a second URL field of a
  // type with several CTAs (e.g. a competition's problem briefs) still belongs
  // in the fact list instead of disappearing from the post.
  if (ctaKey) shown.add(ctaKey);
  if (schema.bodyField) shown.add(schema.bodyField);
  for (const key of PERSON_FIELD_KEYS) shown.add(key);
  const subDef = schema.card.sub ? byKey.get(schema.card.sub) : undefined;
  const subRaw = schema.card.sub ? text(schema.card.sub) : '';
  const lead = schema.card.lead ? fact(schema.card.lead) : null;
  // Every field the author filled has a home: curated facts first, then any
  // other field of this type. A problem brief's technical constraints and
  // evaluation criteria, for instance, must not vanish just because the card
  // config never listed them.
  const factKeys = [...new Set([...(schema.card.facts ?? []), ...schema.fields.map((f) => f.key)])];
  const facts = factKeys
    .filter((key) => !shown.has(key))
    .map(fact)
    .filter((f): f is CardFact => f !== null);

  const layout: CardLayout = schema.card.layout ?? 'tiles';
  let steps: CardView['steps'] = null;
  if (layout === 'stepper' && badgeDef && Array.isArray(badgeDef.options) && typeof badgeDef.options[0] === 'string') {
    const options = [...(badgeDef.options as readonly string[])];
    const at = options.indexOf(badgeRaw);
    if (at >= 0) steps = { options, current: at };
  }

  return {
    layout,
    steps,
    sub: subDef && subRaw ? displayValue(subDef, subRaw) : null,
    lead,
    badge: badgeDef && badgeRaw ? displayValue(badgeDef, badgeRaw) : null,
    badgeLabel: badgeDef && badgeRaw ? badgeDef.label : null,
    stats,
    facts,
    deadline,
    cta,
  };
}
