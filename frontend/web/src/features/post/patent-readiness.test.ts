import {
  PATENT_READINESS_POINTS,
  patentReadinessDetail,
  patentReadinessFromDetails,
  patentReadinessOf,
  readinessAnswerKey,
  readinessProblem,
  scorePatentReadiness,
  type PatentReadiness,
} from './patent-readiness';

const points = PATENT_READINESS_POINTS.map((p) => p.key);

/** Every point answered with one answer. */
const all = (answer: 'yes' | 'partly' | 'no'): PatentReadiness =>
  Object.fromEntries(points.map((key) => [key, answer]));

describe('Patent readiness: the ten disclosure-form points', () => {
  it('keeps the form order and covers all ten points', () => {
    expect(PATENT_READINESS_POINTS).toHaveLength(10);
    expect(PATENT_READINESS_POINTS.map((p) => p.point)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(PATENT_READINESS_POINTS.map((p) => p.key)).toEqual([
      'nature', 'field', 'priorArt', 'synopsis', 'solution',
      'gains', 'components', 'process', 'claims', 'drawings',
    ]);
  });

  it('scores a yes as two, a partly as one and a not-yet as none', () => {
    expect(scorePatentReadiness(all('yes'))).toEqual({
      answered: 10, score: 20, max: 20, verdict: 'strong', complete: true,
    });
    expect(scorePatentReadiness(all('partly')).score).toBe(10);
    expect(scorePatentReadiness(all('no'))).toMatchObject({ answered: 10, score: 0, verdict: 'low' });
  });

  it('bands the score: strong from 14, develop from 7, low below that', () => {
    const yes = (n: number): PatentReadiness =>
      Object.fromEntries(points.map((key, i) => [key, i < n ? 'yes' : 'no']));
    expect(scorePatentReadiness(yes(7)).verdict).toBe('strong');
    expect(scorePatentReadiness(yes(6)).verdict).toBe('develop');
    expect(scorePatentReadiness({ ...yes(3), synopsis: 'partly' }).verdict).toBe('develop');
    expect(scorePatentReadiness(yes(3)).verdict).toBe('low');
  });

  it('is incomplete until every point is answered', () => {
    const { answered, complete } = scorePatentReadiness({ nature: 'yes', field: 'yes' });
    expect(answered).toBe(2);
    expect(complete).toBe(false);
  });

  it('names the points still missing before publishing', () => {
    const answers = all('yes');
    delete answers.field;
    delete answers.solution;
    expect(readinessProblem(answers)).toBe(
      'Answer the 10-point patent readiness check before publishing: points 2, 5.',
    );
    expect(readinessProblem(all('no'))).toBeNull();
  });

  it('reads answers only from their prefixed form values', () => {
    const values = {
      [readinessAnswerKey('nature')]: 'yes',
      [readinessAnswerKey('field')]: ' PARTLY ',
      [readinessAnswerKey('priorArt')]: 'maybe',
      ipProtection: 'PATENT_PENDING',
    };
    expect(patentReadinessOf(values)).toEqual({ nature: 'yes', field: 'partly' });
  });

  it('travels in details as JSON and reads back; malformed values read as empty', () => {
    const answers: PatentReadiness = { nature: 'yes', field: 'partly', priorArt: 'no' };
    const raw = patentReadinessDetail(answers);
    expect(raw).not.toBeNull();
    expect(patentReadinessFromDetails({ patentReadiness: raw })).toEqual(answers);
    expect(patentReadinessDetail({})).toBeNull();
    expect(patentReadinessFromDetails({ patentReadiness: 'not json' })).toEqual({});
    expect(patentReadinessFromDetails({ patentReadiness: '["yes"]' })).toEqual({});
    expect(patentReadinessFromDetails(null)).toEqual({});
  });
});
