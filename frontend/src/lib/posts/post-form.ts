import type { PostType } from '@/lib/api/posts.types';
import type { IconName } from '@/components/landing/icons';
import { bodyFieldFor } from './post-schema';

/**
 * The create-post form's configuration: one renderer, 16 catalog types, no
 * per-type pages and no second hardcoded list. The tile order follows the
 * approved design grid; any type the API adds beyond it keeps API order
 * after the known codes, so nothing is ever dropped or reordered silently.
 *
 * The per-type field sets are in post-schema.ts. A draft needs only a type
 * and a little description; publishing also needs a title and that type's own
 * required fields (post-schema.ts detailErrors).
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
  'event',
  'hackathon',
  'challenge_competition',
  'funding_opportunity',
  'lab_resource',
  'mentor_opportunity',
  'announcement',
] as const;

/** Types only an institution may post; the server enforces it, the picker just hides them. */
export const INSTITUTION_ONLY_TYPES: ReadonlySet<string> = new Set(['announcement']);

/** The catalog an account may pick from: an announcement is for institutions only. */
export function typesForAccount<T extends { id: string }>(types: readonly T[], accountType: string): T[] {
  return accountType === 'institution' ? [...types] : types.filter((t) => !INSTITUTION_ONLY_TYPES.has(t.id));
}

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
 * type, a published post additionally needs a title and a body — so the 16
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
 * Per-type fields live in post-schema.ts: every type asks its own fields.
 * ------------------------------------------------------------------ */

export { schemaFor as formForType } from './post-schema';
export { bodyFieldFor } from './post-schema';

export interface ComposerValues {
  typeId: string;
  title: string;
  description: string;
  /**
   * The selected type's own field values. A type with a `bodyField` (for
   * example startup_idea's Problem statement) uses that field as the post
   * body when the shared Description box is left empty; without this the
   * visible, filled box would be ignored and the composer would ask for
   * "a little more" even though the person has written plenty.
   */
  details?: Readonly<Record<string, string>>;
}

/** The text the "little description" rule checks: the usable shared text, else the type's own body field. */
export function descriptionText(values: ComposerValues): string {
  const shared = values.description.trim();
  const key = bodyFieldFor(values.typeId);
  const own = key ? (values.details?.[key] ?? '').trim() : '';
  // A typed Description always wins when it is long enough (or when neither
  // box qualifies). Only a too-short Description yields to a complete body
  // field, so the composer never rejects text the person can see.
  const min = configFor(values.typeId).minDescription;
  if (shared.length >= min || own.length < min) return shared;
  return own;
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
  if (descriptionText(values).length < config.minDescription) {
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
  event: 'calendar',
  hackathon: 'codeXml',
  challenge_competition: 'trophy',
  funding_opportunity: 'wallet',
  lab_resource: 'flask',
  mentor_opportunity: 'users',
  announcement: 'megaphone',
};

/** Unknown or future types keep the plain file glyph — never a wrong picture. */
export function iconForType(typeId: string): IconName {
  return POST_TYPE_ICONS[typeId] ?? 'file';
}
