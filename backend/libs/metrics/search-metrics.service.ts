import { HttpException, Injectable } from '@nestjs/common';
import { Counter, Gauge, Histogram, Registry } from 'prom-client';

/**
 * The search surfaces measured separately. `suggest` is typeahead; the other
 * three are the full-results kinds. Timeout and cache work can be attributed
 * to the surface that caused it without ever recording what was typed.
 */
export const SEARCH_METRIC_KINDS = ['suggest', 'people', 'posts', 'orgs'] as const;
export type SearchMetricKind = (typeof SEARCH_METRIC_KINDS)[number];

/**
 * How a search request ended:
 *  - `ok`            answered with at least one result
 *  - `zero`          answered, but every result list was empty
 *  - `invalid`       refused before searching (short query, bad cursor)
 *  - `rate_limited`  refused by the per-user limit
 *  - `error`         unexpected failure (database down and the like)
 *
 * `error` is the only outcome that belongs in the error-rate alert; a refused
 * request is the person's input or speed, not a broken service.
 */
export const SEARCH_OUTCOMES = ['ok', 'zero', 'invalid', 'rate_limited', 'error'] as const;
export type SearchOutcome = (typeof SEARCH_OUTCOMES)[number];

/**
 * How the indexer handled a batch (or one invalid message):
 *  - `indexed`  documents were written
 *  - `deleted`  documents were removed because the row is no longer public
 *  - `ignored`  events search does not index, or events with no usable id
 *  - `failed`   the batch could not be written and will be redelivered
 */
export const SEARCH_INDEX_OUTCOMES = ['indexed', 'deleted', 'ignored', 'failed'] as const;
export type SearchIndexOutcome = (typeof SEARCH_INDEX_OUTCOMES)[number];

/**
 * Buckets are chosen around the release targets so p95 and p99 stay readable:
 * typeahead 100 ms, full search 250 ms, and the slow tail up to 10 s where a
 * fallback or a database problem would show up.
 */
export const SEARCH_DURATION_BUCKETS = [
  0.005, 0.01, 0.025, 0.05, 0.075, 0.1, 0.15, 0.25, 0.4, 0.6, 1, 2.5, 5, 10,
] as const;

/**
 * Search counts and timings for the Prometheus scrape on the internal port.
 *
 * Only two labels exist, `kind` and `outcome`, and both come from the fixed
 * lists above. Query text, user ids, cursor values and result rows never reach
 * a label: a metric label is an unbounded string store, and a person's search
 * terms are personal data under the DPDP Act.
 */
@Injectable()
export class SearchMetricsService {
  /** Scraped by the internal metrics listener; see `metrics.server.ts`. */
  readonly registry = new Registry();

  private readonly requests = new Counter({
    name: 'i2hub_search_requests_total',
    help: 'Search requests by surface and outcome.',
    labelNames: ['kind', 'outcome'] as const,
    registers: [this.registry],
  });

  private readonly duration = new Histogram({
    name: 'i2hub_search_duration_seconds',
    help: 'Search request duration by surface and outcome.',
    labelNames: ['kind', 'outcome'] as const,
    buckets: [...SEARCH_DURATION_BUCKETS],
    registers: [this.registry],
  });

  private readonly indexEvents = new Counter({
    name: 'i2hub_search_index_events_total',
    help: 'Search indexer work by outcome.',
    labelNames: ['outcome'] as const,
    registers: [this.registry],
  });

  private readonly indexLag = new Gauge({
    name: 'i2hub_search_index_lag_seconds',
    help: 'Age of the newest event in the last indexed batch.',
    registers: [this.registry],
  });

  private readonly fallbacks = new Counter({
    name: 'i2hub_search_fallback_total',
    help: 'Search requests that fell back from OpenSearch to PostgreSQL.',
    labelNames: ['kind'] as const,
    registers: [this.registry],
  });

  private readonly dlqEvents = new Counter({
    name: 'i2hub_search_dlq_events_total',
    help: 'Search indexer DLQ events by outcome.',
    labelNames: ['outcome'] as const,
    registers: [this.registry],
  });

  private readonly dlqPending = new Gauge({
    name: 'i2hub_search_dlq_pending',
    help: 'Pending search indexer DLQ events. Alert when above threshold.',
    registers: [this.registry],
  });

  private readonly reconciliation = new Counter({
    name: 'i2hub_search_reconciliation_total',
    help: 'Search reconciliation actions by outcome.',
    labelNames: ['outcome'] as const,
    registers: [this.registry],
  });

  /** Records one finished request. Duration is in seconds. */
  observe(kind: SearchMetricKind, outcome: SearchOutcome, seconds: number): void {
    const labels = { kind, outcome };
    this.requests.inc(labels);
    this.duration.observe(labels, seconds);
  }

  /** Records one fallback from OpenSearch to PostgreSQL. */
  recordFallback(kind: SearchMetricKind): void {
    this.fallbacks.inc({ kind });
  }

  recordDlq(outcome: 'queued' | 'replayed' | 'failed', count = 1): void {
    if (!Number.isInteger(count) || count < 1) return;
    this.dlqEvents.inc({ outcome }, count);
  }

  setDlqPending(count: number): void {
    if (!Number.isFinite(count) || count < 0) return;
    this.dlqPending.set(count);
  }

  recordReconciliation(outcome: 'reindexed' | 'deleted' | 'checked' | 'failed', count = 1): void {
    if (!Number.isInteger(count) || count < 1) return;
    this.reconciliation.inc({ outcome }, count);
  }

  /**
   * Records indexer work. `count` is how many documents or events the outcome
   * covers, so one batch is one increment. Lag is the newest event age in the
   * batch; no entity id or event payload is ever a label or a value.
   */
  recordIndex(outcome: SearchIndexOutcome, count = 1, lagSeconds?: number): void {
    if (!Number.isInteger(count) || count < 1) return;
    this.indexEvents.inc({ outcome }, count);
    if (lagSeconds !== undefined && Number.isFinite(lagSeconds)) {
      this.indexLag.set(Math.max(0, lagSeconds));
    }
  }

  /**
   * Runs one search, classifies the outcome and records it, then rethrows.
   *
   * `isEmpty` is given the answer because only the caller knows how many lists
   * a result carries (typeahead has three, a results page has one). Failures
   * are classified from the exception type, never from its message or from the
   * query.
   */
  async measure<T>(
    kind: SearchMetricKind,
    work: () => Promise<T>,
    isEmpty: (result: T) => boolean,
  ): Promise<T> {
    const startedAt = process.hrtime.bigint();
    let outcome: SearchOutcome = 'error';
    try {
      const result = await work();
      outcome = isEmpty(result) ? 'zero' : 'ok';
      return result;
    } catch (error) {
      outcome = searchOutcome(error);
      throw error;
    } finally {
      const seconds = Number(process.hrtime.bigint() - startedAt) / 1_000_000_000;
      this.observe(kind, outcome, seconds);
    }
  }
}

/** Maps a thrown error to its bounded metric outcome. */
export function searchOutcome(error: unknown): SearchOutcome {
  if (error instanceof HttpException) {
    const status = error.getStatus();
    if (status === 429) return 'rate_limited';
    if (status < 500) return 'invalid';
  }
  return 'error';
}
