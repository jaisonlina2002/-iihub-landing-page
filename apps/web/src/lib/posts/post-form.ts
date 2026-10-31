import type { PostType } from '@/lib/api/posts.types';
import type { IconName } from '@/components/landing/icons';

/**
 * The create-post form's configuration: one renderer, 15 catalog types, no
 * per-type pages and no second hardcoded list. The tile order follows the
 * approved design grid; any type the API adds beyond it keeps API order
 * after the known codes, so nothing is ever dropped or reordered silently.
 *
 * The per-type field sets are milestone-2's dynamic groups (their EXTRA
 * design, adapted to the catalog's ids): a titled first field, the type's
 * own middle row of details, and the shared Description box. Required rules
 * stay the documented server rules — only a type, and a title for publishing
 * — so no required field is invented.
 */

/** Approved grid order, row by row (design rows 1-5). */
export const POST_TYPE_DISPLAY_ORDER = [
  'ug_stem_project',
  'pg_project',
  'thesis',
  'research_paper',
  'startup_idea',
  'startup_venture',
  'internship_opening',
  'job_opening',
  'freelance_gig',
  'problem_statement',
  'hackathon',
  'challenge_competition',
  'funding_opportunity',
  'lab_resource',
  'mentor_opportunity',
] as const;

/** Catalog types in the approved grid order. Keyed by `id`, never by label. */
export function sortCatalogTypes(types: readonly PostType[]): PostType[] {
  const rank = new Map<string, number>(
    POST_TYPE_DISPLAY_ORDER.map((code, index) => [code, index]),
  );
  return [...types].sort(
    (a, b) => (rank.get(a.id) ?? 999) - (rank.get(b.id) ?? 999),
  );
}

/**
 * What one post type requires of the form. The documented server rules
 * (TC_POST_007) are the same for every type today — a draft needs only a
 * type, a published post additionally needs a title and a body — so the 15
 * entries share one rule set. A Product decision that changes a single type
 * becomes a one-line edit here; the markup never grows a special case, and
 * no required field is ever invented for an undocumented type.
 */
export interface PostTypeConfig {
  /** Characters the description needs before draft or publish accepts it. */
  minDescription: number;
  /** Publishing fills the title; drafts may leave it empty (server allows). */
  publishNeedsTitle: boolean;
}

const AGREED_RULES: PostTypeConfig = {
  minDescription: 10,
  publishNeedsTitle: true,
};

export const POST_TYPE_CONFIG: Record<string, PostTypeConfig> =
  Object.fromEntries(
    POST_TYPE_DISPLAY_ORDER.map((code) => [code, AGREED_RULES]),
  );

/** The config for a selected type id; unknown/future ids get the agreed rules. */
export function configFor(typeId: string): PostTypeConfig {
  return POST_TYPE_CONFIG[typeId] ?? AGREED_RULES;
}

/* ------------------------------------------------------------------ *
 * Per-type fields, as milestone-2's dynamic field groups show them.
 * ------------------------------------------------------------------ */

/** One middle-row field under the title. */
export interface ComposerFieldDef {
  /** Stable machine key; stored in the draft and, later, the payload. */
  key: string;
  kind: 'text' | 'select';
  /** Visible hint text; text fields carry their name here (placeholder-only). */
  placeholder?: string;
  /** Fixed option list, or 'domains' to resolve from the PST-02 catalog. */
  options?: readonly string[] | 'domains';
  /** Accessible name; selects show no placeholder text, so they need one. */
  ariaLabel: string;
}

/** The field set one type shows: titled first field, middle row, Description. */
export interface PostTypeFormConfig {
  titleLabel: string;
  titlePlaceholder: string;
  fields: readonly ComposerFieldDef[];
}

/** Payment select of milestone-2's opening group (verbatim options). */
const ENGAGEMENT = ['Paid', 'Fee', 'Free'] as const;
/** Venture-stage select of milestone-2's startup group (verbatim options). */
const VENTURE_STAGE = [
  'Idea Stage',
  'MVP / Prototype',
  'Seed Funded',
  'Growth Stage',
] as const;
/**
 * Academic types: a free-text domain + the mentor line. The domain is typed,
 * not picked from a list, because nobody has decided the approved list (it is a
 * Product decision); a list can replace this once there is one.
 */
const ACADEMIC_FIELDS: readonly ComposerFieldDef[] = [
  {
    key: 'domain',
    kind: 'text',
    placeholder: 'Domain / Subject Area...',
    ariaLabel: 'Domain',
  },
  {
    key: 'mentor',
    kind: 'text',
    placeholder: 'Mentor / Guide Name (Optional)...',
    ariaLabel: 'Mentor / Guide Name (Optional)',
  },
];

/** Startup types: stage + location (milestone-2's group). */
const STARTUP_FIELDS: readonly ComposerFieldDef[] = [
  {
    key: 'stage',
    kind: 'select',
    options: VENTURE_STAGE,
    ariaLabel: 'Stage',
  },
  {
    key: 'location',
    kind: 'text',
    placeholder: 'Location (e.g., Bengaluru)...',
    ariaLabel: 'Location (e.g., Bengaluru)',
  },
];

/** Opening types: company, payment, rate, location (milestone-2's group). */
const OPENING_FIELDS: readonly ComposerFieldDef[] = [
  {
    key: 'company',
    kind: 'text',
    placeholder: 'Company / Organization...',
    ariaLabel: 'Company / Organization',
  },
  {
    key: 'payment',
    kind: 'select',
    options: ENGAGEMENT,
    ariaLabel: 'Payment',
  },
  {
    key: 'rate',
    kind: 'text',
    placeholder: 'Stipend / Salary...',
    ariaLabel: 'Stipend / Salary',
  },
  { key: 'location', kind: 'text', placeholder: 'Location...', ariaLabel: 'Location' },
];

/** Sponsored types: sponsor body + reward. */
const SPONSOR_FIELDS: readonly ComposerFieldDef[] = [
  {
    key: 'sponsor',
    kind: 'text',
    placeholder: 'Sponsoring Company / Body...',
    ariaLabel: 'Sponsoring Company / Body',
  },
  {
    key: 'reward',
    kind: 'text',
    placeholder: 'Reward / Stipend...',
    ariaLabel: 'Reward / Stipend',
  },
];

/** Ecosystem enablement types: provider + the amount/location/availability line. */
const PROVIDER_FIELDS: readonly ComposerFieldDef[] = [
  {
    key: 'provider',
    kind: 'text',
    placeholder: 'Provider / Organization Name...',
    ariaLabel: 'Provider / Organization Name',
  },
  {
    key: 'detail',
    kind: 'text',
    placeholder: 'Amount / Location / Availability...',
    ariaLabel: 'Amount / Location / Availability',
  },
];

/**
 * The field set per type, keyed by the frozen catalog code. Titles and
 * placeholders are milestone-2's (they match the approved reference
 * composer), so every type reads the way the team approved it.
 *
 * Adding a field is a config edit, never a page edit: append one
 * ComposerFieldDef to that type's `fields` and the single renderer picks it
 * up — no new page, no special case in the markup. For example, to give
 * `hackathon` an application deadline:
 *
 *   hackathon: {
 *     titleLabel: 'Hackathon Title',
 *     titlePlaceholder: 'e.g., National AgriTech Hackathon 2026',
 *     fields: [
 *       ...SPONSOR_FIELDS,
 *       {
 *         key: 'deadline',
 *         kind: 'text',
 *         placeholder: 'Applications close (e.g., 15 Nov 2026)...',
 *         ariaLabel: 'Applications close',
 *       },
 *     ],
 *   },
 *
 * A select is the same shape with `options: [...]` in place of the
 * placeholder (`options: 'domains'` resolves against the PST-02 catalog).
 * The value travels in the draft's `details.fields` map, so a plain field
 * needs no API change — and it adds no required rule without a Product
 * decision recorded in `PostTypeConfig` above.
 */
export const POST_TYPE_FORMS: Readonly<Record<string, PostTypeFormConfig>> = {
  ug_stem_project: {
    titleLabel: 'Project Title',
    titlePlaceholder: 'e.g., Low-Cost LoRa Sensor Nodes...',
    fields: ACADEMIC_FIELDS,
  },
  pg_project: {
    titleLabel: 'Project Title',
    titlePlaceholder: 'e.g., Adaptive Battery Management System...',
    fields: ACADEMIC_FIELDS,
  },
  thesis: {
    titleLabel: 'Thesis Title',
    titlePlaceholder: 'e.g., A Study on Thin-Film Solar Efficiency...',
    fields: ACADEMIC_FIELDS,
  },
  research_paper: {
    titleLabel: 'Paper Title',
    titlePlaceholder: 'e.g., Multispectral Crop Health Detection...',
    fields: ACADEMIC_FIELDS,
  },
  startup_idea: {
    titleLabel: 'Startup Idea Title',
    titlePlaceholder: 'e.g., AgroSense Robotics',
    fields: STARTUP_FIELDS,
  },
  startup_venture: {
    titleLabel: 'Venture Name',
    titlePlaceholder: 'e.g., AgroSense Robotics Pvt. Ltd.',
    fields: STARTUP_FIELDS,
  },
  problem_statement: {
    titleLabel: 'Problem Statement Title',
    titlePlaceholder: 'e.g., Low-Cost Water Quality Sensing...',
    fields: SPONSOR_FIELDS,
  },
  internship_opening: {
    titleLabel: 'Internship Role',
    titlePlaceholder: 'e.g., EV Battery Management Intern',
    fields: OPENING_FIELDS,
  },
  job_opening: {
    titleLabel: 'Job Title',
    titlePlaceholder: 'e.g., Junior Robotics Engineer',
    fields: OPENING_FIELDS,
  },
  freelance_gig: {
    titleLabel: 'Freelance Gig Title',
    titlePlaceholder: 'e.g., Drone Telemetry Dashboard (Freelance)',
    fields: OPENING_FIELDS,
  },
  mentor_opportunity: {
    titleLabel: 'Mentorship Title',
    titlePlaceholder: 'e.g., Robotics Career Mentorship',
    fields: PROVIDER_FIELDS,
  },
  hackathon: {
    titleLabel: 'Hackathon Title',
    titlePlaceholder: 'e.g., National AgriTech Hackathon 2026',
    fields: SPONSOR_FIELDS,
  },
  challenge_competition: {
    titleLabel: 'Competition Title',
    titlePlaceholder: 'e.g., Smart Mobility Design Challenge',
    fields: SPONSOR_FIELDS,
  },
  funding_opportunity: {
    titleLabel: 'Funding Program Title',
    titlePlaceholder: 'e.g., Atal New India Challenge',
    fields: PROVIDER_FIELDS,
  },
  lab_resource: {
    titleLabel: 'Lab / Resource Name',
    titlePlaceholder: 'e.g., PCB Prototyping Lab',
    fields: PROVIDER_FIELDS,
  },
};

/** Unknown or future ids get the shared title + Description, never invented fields. */
const GENERIC_FORM: PostTypeFormConfig = {
  titleLabel: 'Project Title',
  titlePlaceholder: 'e.g., Low-Cost LoRa Sensor Nodes...',
  fields: [],
};

export function formForType(typeId: string): PostTypeFormConfig {
  return POST_TYPE_FORMS[typeId] ?? GENERIC_FORM;
}

/** A select's options as value/label pairs; 'domains' reads the catalog. */
export function optionsFor(
  field: ComposerFieldDef,
  domains: readonly { id: string; label: string }[],
): { value: string; label: string }[] {
  if (field.options === 'domains') {
    return domains.map((domain) => ({ value: domain.id, label: domain.label }));
  }
  return (field.options ?? []).map((option) => ({
    value: option,
    label: option,
  }));
}

/** The value a select starts on: its first option, like the reference. */
export function defaultOptionFor(
  field: ComposerFieldDef,
  domains: readonly { id: string; label: string }[],
): string {
  return optionsFor(field, domains)[0]?.value ?? '';
}

export interface ComposerValues {
  typeId: string;
  title: string;
  description: string;
}

export type ComposerField = 'type' | 'title' | 'description';
export type FieldErrors = Partial<Record<ComposerField, string>>;

export interface ValidationResult {
  /** Per-field messages for inline display (aria-invalid + describedby). */
  errors: FieldErrors;
  /** The first message for the banner; null when the form may proceed. */
  first: string | null;
}

/** Draft: type + a little description. The title stays optional (server allows). */
export function validateDraft(values: ComposerValues): ValidationResult {
  const config = configFor(values.typeId);
  const errors: FieldErrors = {};
  if (!values.typeId) errors.type = 'Choose what you are posting.';
  if (values.description.trim().length < config.minDescription) {
    errors.description = `Write a little more: at least ${config.minDescription} characters.`;
  }
  return { errors, first: errors.type ?? errors.description ?? null };
}

/** Publish adds the title the server requires of a published post. */
export function validatePublish(values: ComposerValues): ValidationResult {
  const draft = validateDraft(values);
  const errors: FieldErrors = { ...draft.errors };
  if (configFor(values.typeId).publishNeedsTitle && !values.title.trim()) {
    errors.title = 'Add a project title before publishing.';
  }
  return {
    errors,
    first: errors.type ?? errors.title ?? errors.description ?? null,
  };
}

/**
 * One icon per type, echoing the reference site's choice (graduation cap for
 * UG STEM, trophy for Challenge/Competition, ...) drawn from our own stroke
 * set, so the picker keeps a single visual language. Keyed by id, never label.
 */
export const POST_TYPE_ICONS: Readonly<Record<string, IconName>> = {
  ug_stem_project: 'graduationCap',
  pg_project: 'userGraduate',
  thesis: 'book',
  research_paper: 'file',
  startup_idea: 'sparkles',
  startup_venture: 'rocket',
  internship_opening: 'briefcase',
  job_opening: 'building2',
  freelance_gig: 'laptop',
  problem_statement: 'helpCircle',
  hackathon: 'codeXml',
  challenge_competition: 'trophy',
  funding_opportunity: 'wallet',
  lab_resource: 'flask',
  mentor_opportunity: 'users',
};

/** Unknown or future types keep the plain file glyph — never a wrong picture. */
export function iconForType(typeId: string): IconName {
  return POST_TYPE_ICONS[typeId] ?? 'file';
}
