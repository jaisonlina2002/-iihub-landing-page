/**
 * The ten points of the Invention Disclosure Form, asked when an author marks
 * a project "Ready for patent".
 *
 * A patent agent cannot work from a one-line idea: the disclosure form asks
 * for the field, the closest prior art, the problem, what is new, the gains,
 * every component, the process, the claims and two line drawings. We capture
 * the same ten points as a short self-check, score them, and advise open
 * source when almost none of them can be answered - filing on an empty
 * disclosure wastes the author's money, while an open post still gets the
 * work seen.
 *
 * The answers ride in the post's `details` as one JSON string
 * (`patentReadiness`), so the check travels with the post and can be read back
 * without a new column.
 */

/** One point of the form, in the document's own order. */
export const PATENT_READINESS_POINTS = [
  { point: 1, key: 'nature', label: 'Nature of the invention', hint: 'Is it a product or a process?' },
  { point: 2, key: 'field', label: 'Field of the invention', hint: 'Which field or application does it belong to?' },
  { point: 3, key: 'priorArt', label: 'Closest prior art', hint: 'Can you name the closest existing systems or patents?' },
  { point: 4, key: 'synopsis', label: 'Synopsis and novelty', hint: 'Can you state the technical problem and what is new?' },
  { point: 5, key: 'solution', label: 'How the problem is solved', hint: 'Which change in the technical feature solves it?' },
  { point: 6, key: 'gains', label: 'Technical improvement', hint: 'What does it do better than present systems or products?' },
  { point: 7, key: 'components', label: 'Components and their advantages', hint: 'Is every part listed with why it is there?' },
  { point: 8, key: 'process', label: 'Construction and process flow', hint: 'Can you describe how the system is built and works?' },
  { point: 9, key: 'claims', label: 'Features you would claim', hint: 'Can you list the novel features you would claim?' },
  { point: 10, key: 'drawings', label: '2D line drawings', hint: 'Do you have drawings of the conventional system and yours, with every part labelled?' },
] as const;

export type PatentReadinessPoint = (typeof PATENT_READINESS_POINTS)[number];
export type PatentReadinessKey = PatentReadinessPoint['key'];

/** Yes, partly or not yet: an honest self-check, not a filing. */
export const READINESS_ANSWERS = ['yes', 'partly', 'no'] as const;
export type ReadinessAnswer = (typeof READINESS_ANSWERS)[number];

export const READINESS_ANSWER_LABEL: Record<ReadinessAnswer, string> = {
  yes: 'Yes',
  partly: 'Partly',
  no: 'Not yet',
};

/** What the author has answered so far, by point. */
export type PatentReadiness = Partial<Record<PatentReadinessKey, ReadinessAnswer>>;

/** A yes is worth two, a partly one, a not-yet none - twenty in all. */
export const READINESS_MAX = PATENT_READINESS_POINTS.length * 2;

/** "Very low" is a third of the form or less; below this an open post is kinder. */
export const READINESS_LOW_SCORE = 6;
/** From here the disclosure reads like something a patent agent can use. */
export const READINESS_STRONG_SCORE = 14;

export type ReadinessVerdict = 'strong' | 'develop' | 'low';

/** The form value key an answer is kept under (a draft field, not a detail). */
export function readinessAnswerKey(key: PatentReadinessKey): string {
  return `patentReadiness.${key}`;
}

/** Read the answers out of the composer's per-type values. */
export function patentReadinessOf(values: Readonly<Record<string, string>>): PatentReadiness {
  const answers: PatentReadiness = {};
  for (const item of PATENT_READINESS_POINTS) {
    const raw = (values[readinessAnswerKey(item.key)] ?? '').trim().toLowerCase();
    if (raw === 'yes' || raw === 'partly' || raw === 'no') answers[item.key] = raw;
  }
  return answers;
}

/** The points still waiting for an answer, in form order. */
export function unansweredReadinessPoints(answers: PatentReadiness): PatentReadinessPoint[] {
  return PATENT_READINESS_POINTS.filter((item) => !answers[item.key]);
}

/** The live score and its band. */
export function scorePatentReadiness(answers: PatentReadiness): {
  answered: number;
  score: number;
  max: number;
  verdict: ReadinessVerdict;
  complete: boolean;
} {
  let score = 0;
  let answered = 0;
  for (const item of PATENT_READINESS_POINTS) {
    const answer = answers[item.key];
    if (!answer) continue;
    answered += 1;
    score += answer === 'yes' ? 2 : answer === 'partly' ? 1 : 0;
  }
  const verdict: ReadinessVerdict =
    score >= READINESS_STRONG_SCORE ? 'strong' : score > READINESS_LOW_SCORE ? 'develop' : 'low';
  return {
    answered,
    score,
    max: READINESS_MAX,
    verdict,
    complete: answered === PATENT_READINESS_POINTS.length,
  };
}

/**
 * The answer to "can this be published as Ready for patent at all?" - null
 * when every point is answered. Filing needs the full disclosure, so the
 * composer asks for all ten before a Ready-for-patent post goes out.
 */
export function readinessProblem(answers: PatentReadiness): string | null {
  const missing = unansweredReadinessPoints(answers);
  if (missing.length === 0) return null;
  const points = missing.map((item) => item.point).join(', ');
  return `Answer the 10-point patent readiness check before publishing: point${missing.length === 1 ? '' : 's'} ${points}.`;
}

/** The answers as one details value, or null when nothing is answered yet. */
export function patentReadinessDetail(answers: PatentReadiness): string | null {
  const answered = PATENT_READINESS_POINTS.filter((item) => answers[item.key]);
  if (answered.length === 0) return null;
  return JSON.stringify(
    Object.fromEntries(answered.map((item) => [item.key, answers[item.key]])),
  );
}

/** Read the check back from a published post's details (for later surfaces). */
export function patentReadinessFromDetails(
  details: Readonly<Record<string, unknown>> | null | undefined,
): PatentReadiness {
  const raw = details?.['patentReadiness'];
  if (typeof raw !== 'string' || raw.trim() === '') return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    const answers: PatentReadiness = {};
    for (const item of PATENT_READINESS_POINTS) {
      const value = (parsed as Record<string, unknown>)[item.key];
      if (value === 'yes' || value === 'partly' || value === 'no') answers[item.key] = value;
    }
    return answers;
  } catch {
    return {};
  }
}
