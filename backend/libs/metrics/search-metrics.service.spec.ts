import { BadRequestException, HttpException, ServiceUnavailableException } from '@nestjs/common';

import {
  SEARCH_METRIC_KINDS,
  SEARCH_OUTCOMES,
  SearchMetricsService,
  searchOutcome,
} from './search-metrics.service';

describe('SearchMetricsService', () => {
  let metrics: SearchMetricsService;

  beforeEach(() => {
    metrics = new SearchMetricsService();
  });

  it('records a request that found results', async () => {
    const answer = await metrics.measure(
      'people',
      async () => ({ items: [{ id: 'person-1' }] }),
      (result) => result.items.length === 0,
    );

    expect(answer.items).toHaveLength(1);
    const text = await metrics.registry.metrics();
    expect(text).toContain('i2hub_search_requests_total{kind="people",outcome="ok"} 1');
    expect(text).toMatch(/i2hub_search_duration_seconds_count\{kind="people",outcome="ok"\} 1/);
  });

  it('records an empty answer as zero, separately from an error', async () => {
    await metrics.measure(
      'suggest',
      async () => ({ people: [], orgs: [], posts: [] }),
      (result) => result.people.length + result.orgs.length + result.posts.length === 0,
    );
    await metrics
      .measure('suggest', async () => Promise.reject(new Error('database down')), () => false)
      .catch(() => undefined);

    const text = await metrics.registry.metrics();
    expect(text).toContain('i2hub_search_requests_total{kind="suggest",outcome="zero"} 1');
    expect(text).toContain('i2hub_search_requests_total{kind="suggest",outcome="error"} 1');
  });

  it.each([
    ['invalid input', new BadRequestException('Type at least 2 characters.'), 'invalid'],
    ['rate limit', new HttpException('Too many requests', 429), 'rate_limited'],
    ['server failure', new ServiceUnavailableException('Search is unavailable'), 'error'],
    ['plain failure', new Error('unexpected'), 'error'],
  ])('classifies %s without reading the message', async (_name, error, expected) => {
    await metrics.measure('orgs', async () => Promise.reject(error), () => false).catch(() => undefined);

    const text = await metrics.registry.metrics();
    expect(text).toContain(`i2hub_search_requests_total{kind="orgs",outcome="${expected}"} 1`);
  });

  it('records indexer work in counts, with a lag and no entity id', async () => {
    metrics.recordIndex('indexed', 3, 12.5);
    metrics.recordIndex('deleted', 1);
    metrics.recordIndex('failed', 2);

    const text = await metrics.registry.metrics();
    expect(text).toContain('i2hub_search_index_events_total{outcome="indexed"} 3');
    expect(text).toContain('i2hub_search_index_events_total{outcome="deleted"} 1');
    expect(text).toContain('i2hub_search_index_events_total{outcome="failed"} 2');
    expect(text).toContain('i2hub_search_index_lag_seconds 12.5');
    expect(text).not.toContain('11111111-1111');
  });

  it('ignores a zero or negative indexer count', async () => {
    metrics.recordIndex('indexed', 0);
    metrics.recordIndex('indexed', -1);

    const text = await metrics.registry.metrics();
    expect(text).not.toContain('i2hub_search_index_events_total{outcome="indexed"}');
  });

  it('never puts the query or a result row into a label', async () => {
    const query = 'priya-secret-query';
    await metrics.measure(
      'people',
      async () => ({ items: [{ fullName: 'Priya Secret', username: query }] }),
      (result) => result.items.length === 0,
    );

    const text = await metrics.registry.metrics();
    expect(text).not.toContain(query);
    expect(text).not.toContain('Priya Secret');
  });

  it('uses only the fixed label values', async () => {
    await metrics.measure('posts', async () => ({ items: [] }), (result) => result.items.length === 0);

    const json = await metrics.registry.getMetricsAsJSON();
    for (const metric of json) {
      for (const value of metric.values) {
        if (value.labels.kind !== undefined) {
          expect(SEARCH_METRIC_KINDS).toContain(value.labels.kind);
        }
        if (value.labels.outcome !== undefined) {
          expect(SEARCH_OUTCOMES).toContain(value.labels.outcome);
        }
      }
    }
  });
});

describe('searchOutcome', () => {
  it('treats a client refusal as invalid, never as an error', () => {
    expect(searchOutcome(new BadRequestException('Bad cursor'))).toBe('invalid');
    expect(searchOutcome(new HttpException('Too many', 429))).toBe('rate_limited');
    expect(searchOutcome(new HttpException('Nope', 403))).toBe('invalid');
    expect(searchOutcome(new HttpException('Broken', 500))).toBe('error');
    expect(searchOutcome(new Error('broken'))).toBe('error');
    expect(searchOutcome('not an error')).toBe('error');
  });
});
