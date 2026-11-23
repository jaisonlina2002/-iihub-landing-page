import { jest } from '@jest/globals';

import type { SearchMetricsService } from '../../../libs/metrics/search-metrics.service';
import type { OpenSearchClient } from '../../../libs/search/opensearch.client';
import type { SearchIndexService } from './search-index.service';
import { SEARCH_INDEXER_MAX_DELIVER, SearchIndexerWorker, searchIndexerEnabled } from './search-indexer.worker';

const baseEnv = {
  APP_ROLE: 'worker',
  OPENSEARCH_URL: 'https://search.internal:9200',
  NATS_URL: 'nats://nats:4222',
};

function setup(dlq?: any) {
  const applyBatch = jest.fn<(events: unknown) => Promise<unknown>>();
  applyBatch.mockResolvedValue({ events: 1, unique: 1, indexed: 1, deleted: 0, ignored: 0 });
  const index = { applyBatch } as unknown as SearchIndexService;
  const recordIndex = jest.fn<(outcome: string, count?: number, lag?: number) => void>();
  const metrics = { recordIndex } as unknown as SearchMetricsService;
  const client = { isEnabled: () => true } as unknown as OpenSearchClient;

  return { worker: new SearchIndexerWorker(index, metrics, client, dlq), applyBatch, recordIndex };
}

function message(value: unknown, deliveryCount = 1) {
  return {
    data: Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)),
    info: { deliveryCount },
    ack: jest.fn<() => void>(),
    nak: jest.fn<(millis?: number) => void>(),
    term: jest.fn<(reason?: string) => void>(),
  };
}

describe('searchIndexerEnabled', () => {
  it('runs in the worker role when the engine and the bus are configured', () => {
    expect(searchIndexerEnabled({ ...baseEnv })).toBe(true);
    expect(searchIndexerEnabled({ ...baseEnv, APP_ROLE: 'all' })).toBe(true);
  });

  it.each([
    ['the http role', { APP_ROLE: 'http' }],
    ['tests', { NODE_ENV: 'test' }],
    ['an explicit off switch', { SEARCH_INDEXER: 'off' }],
    ['a missing engine', { OPENSEARCH_URL: '' }],
    ['a missing bus', { NATS_URL: '' }],
  ])('does not run with %s', (_name, change) => {
    expect(searchIndexerEnabled({ ...baseEnv, ...change })).toBe(false);
  });
});

describe('SearchIndexerWorker.handleMessages', () => {
  it('acknowledges a batch only after the index write succeeds', async () => {
    const { worker, applyBatch, recordIndex } = setup();
    const first = message({
      subject: 'i2hub.profile.profile.updated.v1',
      payload: { userId: '11111111-1111-4111-8111-111111111111' },
      occurredAt: new Date(Date.now() - 2_000).toISOString(),
    });
    const second = message({
      subject: 'i2hub.post.post.published.v1',
      payload: { postId: '22222222-2222-4222-8222-222222222222' },
      occurredAt: new Date().toISOString(),
    });

    await worker.handleMessages([first, second]);

    expect(applyBatch).toHaveBeenCalledWith([
      { subject: 'i2hub.profile.profile.updated.v1', payload: { userId: '11111111-1111-4111-8111-111111111111' } },
      { subject: 'i2hub.post.post.published.v1', payload: { postId: '22222222-2222-4222-8222-222222222222' } },
    ]);
    expect(first.ack).toHaveBeenCalled();
    expect(second.ack).toHaveBeenCalled();
    expect(recordIndex).toHaveBeenCalledWith('indexed', 1, expect.any(Number));
  });

  it('terminates a message whose body is not an event envelope', async () => {
    const { worker, applyBatch, recordIndex } = setup();
    const broken = message('not json');

    await worker.handleMessages([broken]);

    expect(broken.term).toHaveBeenCalledWith('invalid-event');
    expect(recordIndex).toHaveBeenCalledWith('ignored');
    expect(applyBatch).not.toHaveBeenCalled();
  });

  it('asks for a redelivery when the write fails, and terminates it after the last try', async () => {
    const { worker, applyBatch, recordIndex } = setup();
    applyBatch.mockRejectedValueOnce(new Error('engine down')).mockRejectedValueOnce(new Error('engine down'));
    const retry = message({ subject: 'i2hub.profile.profile.updated.v1', payload: { userId: 'x' } }, 1);
    const last = message({ subject: 'i2hub.profile.profile.updated.v1', payload: { userId: 'x' } }, SEARCH_INDEXER_MAX_DELIVER);

    await worker.handleMessages([retry, last]);

    expect(retry.nak).toHaveBeenCalledWith(5_000);
    expect(last.term).toHaveBeenCalledWith('search-index-failed');
    expect(recordIndex).toHaveBeenCalledWith('failed', 2);
  });

  it('enqueues to DLQ and acks on final delivery failure when DLQ is configured', async () => {
    const dlq = { enqueue: jest.fn<(input: unknown) => Promise<void>>().mockResolvedValue(undefined) };
    const { worker, applyBatch, recordIndex } = setup(dlq);
    applyBatch.mockRejectedValueOnce(new Error('engine down'));
    const last = message({ subject: 'i2hub.profile.profile.updated.v1', payload: { userId: 'x' } }, SEARCH_INDEXER_MAX_DELIVER);

    await worker.handleMessages([last]);

    expect(dlq.enqueue).toHaveBeenCalledWith(expect.objectContaining({
      subject: 'i2hub.profile.profile.updated.v1',
      attempts: SEARCH_INDEXER_MAX_DELIVER,
      error: 'engine down',
    }));
    expect(last.ack).toHaveBeenCalled();
    expect(last.term).not.toHaveBeenCalled();
    expect(recordIndex).toHaveBeenCalledWith('failed', 1);
  });
});
