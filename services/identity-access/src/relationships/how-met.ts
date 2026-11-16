/**
 * "How do you know them?" for a connection request.
 *
 * Pure functions, so the privacy rule is in one place and easy to test:
 *  - The sender's options always come from the SENDER's own education and work.
 *  - A place is marked as shared (and can be the pre-selected best match) only
 *    when the receiver's full profile is visible to the sender
 *    (profileView = 'full'). For a private profile nothing about the receiver is
 *    used, so the step can never reveal where a private person studied or worked.
 *  - The check against the receiver's profile ("matches your profile") is shown
 *    to the receiver only, who already knows their own data.
 */

export const HOW_MET_KINDS = ['work', 'college', 'school', 'i2hub', 'other'] as const;
export type HowMetKind = (typeof HOW_MET_KINDS)[number];

/** Longest "Other" text. */
export const HOW_MET_OTHER_MAX = 100;

const SCHOOL_LEVELS = new Set(['school', 'higher_secondary']);

/** One education or work entry, as both sides are compared. */
export interface PlaceEntry {
  kind: 'work' | 'college' | 'school';
  /** institution_id or organization_id; null for a typed-in place. */
  placeId: string | null;
  placeName: string;
  startYear: number | null;
  endYear: number | null;
}

export interface HowMetOption {
  /** Stable key for the client's radio group. */
  key: string;
  kind: HowMetKind;
  placeId: string | null;
  placeName: string | null;
  /** Shared with the receiver (only ever set when their profile is visible). */
  shared: boolean;
  /** The years both were there, when shared and overlapping: "2021–2023". */
  together: string | null;
  /** The sender's own years at the place: "2019–2023". */
  years: string | null;
}

export interface HowMetContext {
  /** matched: the receiver's profile was used; self: only the sender's; none: no step. */
  mode: 'matched' | 'self' | 'none';
  options: HowMetOption[];
  recommended: string | null;
}

export function educationEntry(e: {
  institutionId: string | null;
  institutionName: string;
  qualificationLevel: string;
  startYear: number | null;
  endYear: number | null;
}): PlaceEntry {
  return {
    kind: SCHOOL_LEVELS.has(e.qualificationLevel) ? 'school' : 'college',
    placeId: e.institutionId,
    placeName: e.institutionName,
    startYear: e.startYear,
    endYear: e.endYear,
  };
}

export function workEntry(e: {
  organizationId: string | null;
  institutionId: string | null;
  organisationName: string;
  startYear: number | null;
  endYear: number | null;
}): PlaceEntry {
  return {
    kind: 'work',
    placeId: e.organizationId ?? e.institutionId,
    placeName: e.organisationName,
    startYear: e.startYear,
    endYear: e.endYear,
  };
}

const norm = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ');

/** Same place: the same page id, or (both typed in) the same name. */
export function samePlace(a: PlaceEntry, b: PlaceEntry): boolean {
  if (a.kind !== b.kind && !(a.kind !== 'work' && b.kind !== 'work')) return false;
  if (a.placeId && b.placeId) return a.placeId === b.placeId;
  return norm(a.placeName) === norm(b.placeName);
}

/** The years two stays overlap ("2021–2023"), or null. An open end counts as this year. */
export function overlapYears(a: PlaceEntry, b: PlaceEntry, thisYear = new Date().getFullYear()): string | null {
  if (a.startYear == null || b.startYear == null) return null;
  const start = Math.max(a.startYear, b.startYear);
  const end = Math.min(a.endYear ?? thisYear, b.endYear ?? thisYear);
  if (end < start) return null;
  return start === end ? String(start) : `${start}–${end}`;
}

export function yearsOf(e: { startYear: number | null; endYear: number | null }): string | null {
  if (e.startYear == null) return null;
  if (e.endYear == null) return `${e.startYear}–now`;
  return e.startYear === e.endYear ? String(e.startYear) : `${e.startYear}–${e.endYear}`;
}

const keyOf = (kind: HowMetKind, placeId: string | null, placeName: string | null) =>
  `${kind}:${placeId ?? norm(placeName ?? '')}`;

/**
 * The options for the sender. `receiver` is null when the receiver's profile is
 * not visible to the sender: then nothing is matched or marked as shared.
 */
export function buildHowMet(sender: PlaceEntry[], receiver: PlaceEntry[] | null): HowMetContext {
  const seen = new Set<string>();
  const options: HowMetOption[] = [];
  for (const mine of sender) {
    const key = keyOf(mine.kind, mine.placeId, mine.placeName);
    if (seen.has(key)) continue;
    seen.add(key);
    const theirs = receiver?.find((r) => samePlace(mine, r)) ?? null;
    options.push({
      key,
      kind: mine.kind,
      placeId: mine.placeId,
      placeName: mine.placeName,
      shared: theirs !== null,
      together: theirs ? overlapYears(mine, theirs) : null,
      years: yearsOf(mine),
    });
  }
  // Shared places first: worked or studied together (overlapping years) before the rest.
  const rank = (o: HowMetOption) => (o.together ? 0 : o.shared ? 1 : 2);
  options.sort((a, b) => rank(a) - rank(b));
  const recommended = options.find((o) => o.shared)?.key ?? null;
  options.push(
    { key: 'i2hub', kind: 'i2hub', placeId: null, placeName: null, shared: false, together: null, years: null },
    { key: 'other', kind: 'other', placeId: null, placeName: null, shared: false, together: null, years: null },
  );
  return { mode: receiver ? 'matched' : 'self', options, recommended };
}

/** What the receiver sees about the sender's answer, checked against their own profile. */
export interface HowMetForReceiver {
  kind: HowMetKind;
  placeName: string | null;
  other: string | null;
  /** match: the place is on the receiver's own profile too; none: it is not; null: nothing to check. */
  check: 'match' | 'none' | null;
}

export function howMetForReceiver(
  row: { howMetKind: string | null; howMetPlaceId: string | null; howMetPlaceName: string | null; howMetOther: string | null },
  receiver: PlaceEntry[],
): HowMetForReceiver | null {
  const kind = row.howMetKind as HowMetKind | null;
  if (!kind || !HOW_MET_KINDS.includes(kind)) return null;
  if (kind === 'i2hub' || kind === 'other') {
    return { kind, placeName: null, other: kind === 'other' ? row.howMetOther : null, check: null };
  }
  const claim: PlaceEntry = { kind, placeId: row.howMetPlaceId, placeName: row.howMetPlaceName ?? '', startYear: null, endYear: null };
  const onMine = receiver.some((r) => samePlace(claim, r));
  return { kind, placeName: row.howMetPlaceName, other: null, check: onMine ? 'match' : 'none' };
}
