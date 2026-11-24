import { OpenSearchClient, type OpenSearchRequest, type OpenSearchRequester } from './opensearch.client';
import type { OpenSearchConfig } from './opensearch.config';

const config: OpenSearchConfig = {
  url: 'https://search.internal:9200',
  username: 'search',
  password: 'secret',
  timeoutMs: 100,
  bulkTimeoutMs: 500,
  failureThreshold: 5,
  cooldownMs: 1_000,
  tlsInsecure: false,
  ca: null,
  indexPrefix: 'i2hub',
  replicas: 1,
};

function requesterReturning(...responses: Awaited<ReturnType<OpenSearchRequester>>[]) {
  const calls: OpenSearchRequest[] = [];
  const requester: OpenSearchRequester = async (request) => {
    calls.push(request);
    const response = responses.shift();
    if (!response) throw new Error('no response queued');
    return response;
  };
  return { calls, requester };
}

describe('OpenSearchClient', () => {
  it('is disabled without a config and refuses calls', async () => {
    const client = new OpenSearchClient(null);

    expect(client.isEnabled()).toBe(false);
    await expect(
      client.bulk([{ type: 'delete', index: 'i2hub-people-v1', id: 'id', version: 1 }]),
    ).rejects.toThrow(/not configured/);
  });

  it('creates a missing index and aligns replicas on an existing one', async () => {
    const first = requesterReturning(
      { status: 404, body: '' },
      { status: 200, body: '{"acknowledged":true}' },
    );
    const client = new OpenSearchClient(config, first.requester);

    await client.ensureIndex('i2hub-people-v1', { settings: { number_of_shards: 1 }, mappings: { dynamic: 'strict' } });
    expect(first.calls.map((call) => call.method)).toEqual(['HEAD', 'PUT']);
    expect(first.calls[1]!.path).toBe('/i2hub-people-v1');
    expect(JSON.parse(first.calls[1]!.body!)).toEqual({
      settings: { number_of_shards: 1, number_of_replicas: 1 },
      mappings: { dynamic: 'strict' },
    });

    const second = requesterReturning(
      { status: 200, body: '' },
      { status: 200, body: JSON.stringify({ 'i2hub-people-v1': { settings: { index: { number_of_replicas: '1' } } } }) },
      { status: 200, body: '{"acknowledged":true}' },
    );
    await new OpenSearchClient(config, second.requester).ensureIndex('i2hub-people-v1', {
      settings: {},
      mappings: { properties: { fullName: { type: 'keyword' } } },
    });
    expect(second.calls.map((c) => c.method + ' ' + c.path)).toEqual([
      'HEAD /i2hub-people-v1',
      'GET /i2hub-people-v1/_settings',
      'PUT /i2hub-people-v1/_mapping',
    ]);
  });

  it('accepts an index created by a worker that started at the same time', async () => {
    const fake = requesterReturning(
      { status: 404, body: '' },
      { status: 400, body: '{"error":{"type":"resource_already_exists_exception"}}' },
      { status: 200, body: JSON.stringify({ 'i2hub-people-v1': { settings: { index: { number_of_replicas: '1' } } } }) },
      { status: 200, body: '{"acknowledged":true}' },
    );

    await new OpenSearchClient(config, fake.requester).ensureIndex('i2hub-people-v1', {
      settings: {},
      mappings: { properties: { fullName: { type: 'keyword' } } },
    });
    expect(fake.calls.map((c) => c.method + ' ' + c.path)).toEqual([
      'HEAD /i2hub-people-v1',
      'PUT /i2hub-people-v1',
      'GET /i2hub-people-v1/_settings',
      'PUT /i2hub-people-v1/_mapping',
    ]);
  });

  it('moves an existing alias onto the current versioned index when it points elsewhere', async () => {
    const fake = requesterReturning(
      { status: 200, body: JSON.stringify({ 'i2hub-people-v1': { aliases: { 'i2hub-people': { is_write_index: true } } } }) },
      { status: 200, body: JSON.stringify({ acknowledged: true }) },
    );
    const client = new OpenSearchClient(config, fake.requester);

    await client.ensureAlias('i2hub-people', 'i2hub-people-v2');

    expect(fake.calls.map((c) => c.method + ' ' + c.path)).toEqual(['GET /_alias/i2hub-people', 'POST /_aliases']);
    expect(JSON.parse(fake.calls[1]!.body!)).toEqual({
      actions: [
        { remove: { index: 'i2hub-people-v1', alias: 'i2hub-people' } },
        { add: { index: 'i2hub-people-v2', alias: 'i2hub-people', is_write_index: true } },
      ],
    });
  });

  it('repairs an alias left on two write indexes by a failed swap', async () => {
    const fake = requesterReturning(
      {
        status: 200,
        body: JSON.stringify({
          'i2hub-people-v1': { aliases: { 'i2hub-people': { is_write_index: true } } },
          'i2hub-people-v2': { aliases: { 'i2hub-people': { is_write_index: true } } },
        }),
      },
      { status: 200, body: JSON.stringify({ acknowledged: true }) },
    );
    const client = new OpenSearchClient(config, fake.requester);

    await client.ensureAlias('i2hub-people', 'i2hub-people-v2');

    expect(fake.calls.map((c) => c.method + ' ' + c.path)).toEqual(['GET /_alias/i2hub-people', 'POST /_aliases']);
    expect(JSON.parse(fake.calls[1]!.body!)).toEqual({
      actions: [
        { remove: { index: 'i2hub-people-v1', alias: 'i2hub-people' } },
        { remove: { index: 'i2hub-people-v2', alias: 'i2hub-people' } },
        { add: { index: 'i2hub-people-v2', alias: 'i2hub-people', is_write_index: true } },
      ],
    });
  });

  it('keeps an alias that already points at the current versioned index', async () => {
    const fake = requesterReturning(
      { status: 200, body: JSON.stringify({ 'i2hub-people-v2': { aliases: { 'i2hub-people': { is_write_index: true } } } }) },
    );
    const client = new OpenSearchClient(config, fake.requester);

    await client.ensureAlias('i2hub-people', 'i2hub-people-v2');

    expect(fake.calls.map((c) => c.method + ' ' + c.path)).toEqual(['GET /_alias/i2hub-people']);
  });

  it('creates a missing alias', async () => {
    const fake = requesterReturning(
      { status: 404, body: '' },
      { status: 200, body: '{"acknowledged":true}' },
    );
    const client = new OpenSearchClient(config, fake.requester);

    await client.ensureAlias('i2hub-people', 'i2hub-people-v2');

    expect(fake.calls.map((c) => c.method + ' ' + c.path)).toEqual(['GET /_alias/i2hub-people', 'POST /_aliases']);
  });

  it('sends one NDJSON bulk with external versioning', async () => {
    const fake = requesterReturning({
      status: 200,
      body: JSON.stringify({
        errors: true,
        items: [{ index: { status: 201 } }, { delete: { status: 200 } }, { index: { status: 409 } }],
      }),
    });
    const client = new OpenSearchClient(config, fake.requester);

    const result = await client.bulk([
      { type: 'index', index: 'i2hub-people-v1', id: 'person-1', version: 10, document: { id: 'person-1' } },
      { type: 'delete', index: 'i2hub-people-v1', id: 'person-2', version: 11 },
    ]);

    expect(result).toEqual({ indexed: 1, deleted: 1, conflicts: 1 });
    expect(fake.calls[0]!.path).toBe('/_bulk');
    expect(fake.calls[0]!.contentType).toBe('application/x-ndjson');
    const lines = fake.calls[0]!.body!.trim().split('\n').map((line) => JSON.parse(line));
    expect(lines).toEqual([
      { index: { _index: 'i2hub-people-v1', _id: 'person-1', version: 10, version_type: 'external_gte' } },
      { id: 'person-1' },
      { delete: { _index: 'i2hub-people-v1', _id: 'person-2', version: 11, version_type: 'external_gte' } },
    ]);
  });

  it('treats deleting an absent document as done and throws on a real bulk error', async () => {
    const missing = requesterReturning({
      status: 200,
      body: JSON.stringify({ errors: true, items: [{ delete: { status: 404 } }] }),
    });
    const result = await new OpenSearchClient(config, missing.requester).bulk([
      { type: 'delete', index: 'i2hub-people-v1', id: 'person-1', version: 1 },
    ]);
    expect(result.deleted).toBe(1);

    const broken = requesterReturning({
      status: 200,
      body: JSON.stringify({ errors: true, items: [{ index: { status: 503 } }] }),
    });
    await expect(
      new OpenSearchClient(config, broken.requester).bulk([
        { type: 'index', index: 'i2hub-people-v1', id: 'person-1', version: 1, document: {} },
      ]),
    ).rejects.toThrow(/bulk item failed/);
  });

  it('opens the circuit after consecutive transport failures', async () => {
    let calls = 0;
    const failing: OpenSearchRequester = async () => {
      calls += 1;
      throw new Error('connection refused');
    };
    const client = new OpenSearchClient({ ...config, failureThreshold: 2, cooldownMs: 60_000 }, failing);

    await expect(client.health()).rejects.toThrow(/connection refused/);
    await expect(client.health()).rejects.toThrow(/connection refused/);
    await expect(client.health()).rejects.toThrow(/circuit is open/);
    expect(client.isCircuitOpen()).toBe(true);
    expect(calls).toBe(2);
  });

  it('reports cluster health', async () => {
    const fake = requesterReturning({ status: 200, body: '{"status":"yellow"}' });
    await expect(new OpenSearchClient(config, fake.requester).health()).resolves.toEqual({ status: 'yellow' });
  });

  it('disables query insights cluster settings on start', async () => {
    const fake = requesterReturning({ status: 200, body: '{"acknowledged":true}' });
    const client = new OpenSearchClient(config, fake.requester);

    await client.ensureClusterSettings();

    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0]).toMatchObject({ method: 'PUT', path: '/_cluster/settings' });
    expect(JSON.parse(fake.calls[0]!.body!)).toEqual({
      persistent: {
        'search.insights.top_queries.latency.enabled': false,
        'search.insights.top_queries.cpu.enabled': false,
        'search.insights.top_queries.memory.enabled': false,
      },
    });
  });

  it('creates an internal index template with the configured replica count', async () => {
    const fake = requesterReturning({ status: 200, body: '{"acknowledged":true}' });
    const client = new OpenSearchClient({ ...config, replicas: 0 }, fake.requester);

    await client.ensureIndexTemplates();

    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0]).toMatchObject({ method: 'PUT', path: '/_index_template/i2hub-internal-replicas' });
    expect(JSON.parse(fake.calls[0]!.body!)).toEqual({
      index_patterns: ['security-auditlog-*', 'top_queries-*', '.opendistro-*', '.opensearch-*', '.plugins-*'],
      priority: 10,
      template: { settings: { number_of_replicas: 0 } },
    });
  });
});
