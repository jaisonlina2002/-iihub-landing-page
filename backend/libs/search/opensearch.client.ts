import { Logger } from '@nestjs/common';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest, type RequestOptions } from 'node:https';

import type { OpenSearchConfig } from './opensearch.config';

export const OPENSEARCH_CONFIG = Symbol('OPENSEARCH_CONFIG');

/** One HTTP call, isolated so the tests do not need a network. */
export interface OpenSearchRequest {
  method: 'GET' | 'HEAD' | 'PUT' | 'POST' | 'DELETE';
  path: string;
  body?: string;
  timeoutMs: number;
  contentType?: string;
}

export interface OpenSearchResponse {
  status: number;
  body: string;
}

export type OpenSearchRequester = (request: OpenSearchRequest) => Promise<OpenSearchResponse>;

export type OpenSearchBulkOperation =
  | { type: 'index'; index: string; id: string; version: number; document: Record<string, unknown> }
  | { type: 'delete'; index: string; id: string; version: number };

export interface OpenSearchBulkResult {
  indexed: number;
  deleted: number;
  /** A newer document was already present (409); not an error for a replay. */
  conflicts: number;
}

export class OpenSearchUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OpenSearchUnavailableError';
  }
}

export class OpenSearchBulkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OpenSearchBulkError';
  }
}

/**
 * The OpenSearch client: a small, explicit HTTP client rather than a vendor
 * SDK, so the dependency surface stays tiny and every request is visible.
 *
 * The client is off when OPENSEARCH_URL is unset. A transport failure (timeout,
 * connection refused) opens a circuit after a few consecutive failures; calls
 * then fail immediately for the cooldown, which keeps a dead engine from
 * holding request threads. Search code catches this and uses the PostgreSQL
 * fallback.
 *
 * Nothing here ever logs a document, a password or a query.
 */
export class OpenSearchClient {
  private readonly logger = new Logger(OpenSearchClient.name);
  private readonly requester: OpenSearchRequester | null;
  private failures = 0;
  private openUntil = 0;

  constructor(
    private readonly config: OpenSearchConfig | null,
    requester?: OpenSearchRequester,
  ) {
    this.requester = config ? (requester ?? nodeRequester(config)) : null;
  }

  isEnabled(): boolean {
    return this.config !== null && this.requester !== null;
  }

  /** The index name prefix; safe to read even when the client is off. */
  get indexPrefix(): string {
    return this.config?.indexPrefix ?? 'i2hub';
  }

  /** True while the circuit is open, so callers can choose the fallback first. */
  isCircuitOpen(): boolean {
    return Date.now() < this.openUntil;
  }

  async health(): Promise<{ status: string }> {
    const response = await this.call('GET', '/_cluster/health', undefined, this.config?.timeoutMs ?? 2_000);
    if (response.status !== 200) throw new OpenSearchUnavailableError(`OpenSearch health returned HTTP ${response.status}.`);
    const parsed = parseJson(response.body) as { status?: unknown };
    return { status: typeof parsed.status === 'string' ? parsed.status : 'unknown' };
  }

  /**
   * Creates an index when it is missing. Existing indexes keep their mappings
   * (mapping changes are a rebuild), but replica count is aligned to config so
   * single-node staging can run with 0 replicas. Additive mapping fields are
   * applied on start so new query fields become available on existing indexes.
   */
  async ensureIndex(name: string, definition: { settings: Record<string, unknown>; mappings: Record<string, unknown> }): Promise<void> {
    const replicas = this.config?.replicas ?? 1;
    const path = `/${encodeURIComponent(name)}`;
    const head = await this.call('HEAD', path, undefined, this.config?.timeoutMs ?? 2_000);
    if (head.status === 200) {
      await this.ensureReplicas(name, replicas);
      await this.ensureMappings(name, definition.mappings);
      return;
    }
    if (head.status !== 404) throw new OpenSearchUnavailableError(`OpenSearch index check returned HTTP ${head.status}.`);

    const body = JSON.stringify({ ...definition, settings: { ...definition.settings, number_of_replicas: replicas } });
    const response = await this.call('PUT', path, body, this.config?.timeoutMs ?? 2_000);
    if (response.status === 200) {
      this.logger.log(`search.index.created ${name} replicas=${replicas}`);
      return;
    }
    // Two workers starting together can race; the loser sees "already exists".
    if (response.status === 400 && response.body.includes('resource_already_exists_exception')) {
      await this.ensureReplicas(name, replicas);
      await this.ensureMappings(name, definition.mappings);
      return;
    }
    throw new OpenSearchUnavailableError(`OpenSearch index create returned HTTP ${response.status}.`);
  }

  /**
   * Points the alias at the current versioned index. Creates it when missing.
   * When it exists, removes it from every index currently carrying it and adds
   * it to `index` as the write index in one atomic request: a rebuild builds the
   * new versioned index next to the old one, backfills it, then moves the alias
   * (see docs/search/search-ops.md). Removing every old target also repairs an
   * alias left with two write indexes by a failed swap.
   */
  async ensureAlias(alias: string, index: string): Promise<void> {
    const path = `/_alias/${encodeURIComponent(alias)}`;
    const existing = await this.call('GET', path, undefined, this.config?.timeoutMs ?? 2_000);
    if (existing.status === 404) {
      const body = JSON.stringify({ actions: [{ add: { index, alias, is_write_index: true } }] });
      const created = await this.call('POST', '/_aliases', body, this.config?.timeoutMs ?? 2_000);
      if (created.status === 200) {
        this.logger.log(`search.alias.created ${alias}->${index}`);
        return;
      }
      // Race: another worker created it.
      if (created.status === 400 && created.body.includes('resource_already_exists_exception')) return;
      throw new OpenSearchUnavailableError(`OpenSearch alias create returned HTTP ${created.status}.`);
    }
    if (existing.status !== 200) throw new OpenSearchUnavailableError(`OpenSearch alias check returned HTTP ${existing.status}.`);

    const targets = this.aliasTargets(existing.body, alias);
    if (targets.length === 1 && targets[0] === index) return;

    const actions: Array<Record<string, unknown>> = targets.map((target) => ({ remove: { index: target, alias } }));
    actions.push({ add: { index, alias, is_write_index: true } });
    const moved = await this.call('POST', '/_aliases', JSON.stringify({ actions }), this.config?.timeoutMs ?? 2_000);
    if (moved.status !== 200) throw new OpenSearchUnavailableError(`OpenSearch alias swap returned HTTP ${moved.status}.`);
    this.logger.log(`search.alias.moved ${alias} [${targets.join(',')}]->${index}`);
  }

  /** Atomically swaps an alias from old index to new index. */
  async swapAlias(alias: string, fromIndex: string, toIndex: string): Promise<void> {
    const body = JSON.stringify({
      actions: [
        { remove: { index: fromIndex, alias } },
        { add: { index: toIndex, alias, is_write_index: true } },
      ],
    });
    const response = await this.call('POST', '/_aliases', body, this.config?.timeoutMs ?? 2_000);
    if (response.status !== 200) {
      throw new OpenSearchUnavailableError(`OpenSearch alias swap returned HTTP ${response.status}.`);
    }
    this.logger.log(`search.alias.swapped ${alias} ${fromIndex}->${toIndex}`);
  }

  /**
   * Index names currently carrying `alias`. GET /_alias/<name> is keyed by
   * index name, with the alias inside each index's `aliases` object.
   */
  private aliasTargets(body: string, alias: string): string[] {
    const parsed = parseJson(body) as Record<string, { aliases?: Record<string, unknown> }>;
    return Object.entries(parsed)
      .filter(([, info]) => info?.aliases !== undefined && Object.prototype.hasOwnProperty.call(info.aliases, alias))
      .map(([indexName]) => indexName);
  }

  private async ensureMappings(name: string, mappings: unknown): Promise<void> {
    const properties = (mappings as { properties?: unknown })?.properties;
    if (!properties || typeof properties !== 'object') return;
    const response = await this.call(
      'PUT',
      `/${encodeURIComponent(name)}/_mapping`,
      JSON.stringify({ properties }),
      this.config?.timeoutMs ?? 2_000,
    );
    if (response.status === 200) return;
    // Additive mapping updates can fail on incompatible existing fields; log and continue so startup stays up.
    this.logger.warn(`search.index.mapping_skipped ${name} status=${response.status}`);
  }

  private async ensureReplicas(name: string, replicas: number): Promise<void> {
    const path = `/${encodeURIComponent(name)}/_settings`;
    const get = await this.call('GET', path, undefined, this.config?.timeoutMs ?? 2_000);
    if (get.status !== 200) throw new OpenSearchUnavailableError(`OpenSearch settings read returned HTTP ${get.status}.`);
    const parsed = parseJson(get.body) as Record<string, any>;
    const current = parsed?.[name]?.settings?.index?.number_of_replicas ?? parsed?.[name]?.settings?.['index.number_of_replicas'];
    if (String(current) === String(replicas)) return;
    const put = await this.call('PUT', path, JSON.stringify({ index: { number_of_replicas: replicas } }), this.config?.timeoutMs ?? 2_000);
    if (put.status !== 200) throw new OpenSearchUnavailableError(`OpenSearch settings update returned HTTP ${put.status}.`);
    this.logger.log(`search.index.replicas ${name} ${String(current)}->${replicas}`);
  }

  /**
   * Disables query insights. It stores query text, which must never be stored.
   * Applied on start so a fresh cluster gets the same safe setting.
   */
  async ensureClusterSettings(): Promise<void> {
    const body = JSON.stringify({
      persistent: {
        'search.insights.top_queries.latency.enabled': false,
        'search.insights.top_queries.cpu.enabled': false,
        'search.insights.top_queries.memory.enabled': false,
      },
    });
    const response = await this.call('PUT', '/_cluster/settings', body, this.config?.timeoutMs ?? 2_000);
    if (response.status !== 200) {
      throw new OpenSearchUnavailableError(`OpenSearch cluster settings returned HTTP ${response.status}.`);
    }
  }

  /**
   * Internal/plugin indexes (audit logs, top queries) must follow the same
   * replica setting as the search indexes so a single-node staging cluster
   * stays green.
   */
  async ensureIndexTemplates(): Promise<void> {
    const replicas = this.config?.replicas ?? 1;
    const body = JSON.stringify({
      index_patterns: ['security-auditlog-*', 'top_queries-*', '.opendistro-*', '.opensearch-*', '.plugins-*'],
      priority: 10,
      template: { settings: { number_of_replicas: replicas } },
    });
    const response = await this.call('PUT', '/_index_template/i2hub-internal-replicas', body, this.config?.timeoutMs ?? 2_000);
    if (response.status !== 200) {
      throw new OpenSearchUnavailableError(`OpenSearch index template returned HTTP ${response.status}.`);
    }
  }

  /** Runs a search query against an index or alias. */
  async search(index: string, body: Record<string, unknown>, timeoutMs = this.config?.timeoutMs ?? 2_000): Promise<Record<string, unknown>> {
    const response = await this.call(
      'POST',
      `/${encodeURIComponent(index)}/_search`,
      JSON.stringify(body),
      timeoutMs,
    );
    if (response.status !== 200) {
      throw new OpenSearchUnavailableError(`OpenSearch search returned HTTP ${response.status}.`);
    }
    return parseJson(response.body);
  }

  /** Fetches documents by id from one index. Missing docs are omitted. */
  async mget(index: string, ids: string[], timeoutMs = this.config?.timeoutMs ?? 2_000): Promise<Map<string, Record<string, unknown>>> {
    if (ids.length === 0) return new Map();
    const response = await this.call(
      'POST',
      `/${encodeURIComponent(index)}/_mget`,
      JSON.stringify({ ids }),
      timeoutMs,
    );
    if (response.status !== 200) {
      throw new OpenSearchUnavailableError(`OpenSearch mget returned HTTP ${response.status}.`);
    }
    const body = parseJson(response.body) as { docs?: Array<{ _id?: string; found?: boolean; _source?: Record<string, unknown> }> };
    const out = new Map<string, Record<string, unknown>>();
    for (const doc of body.docs ?? []) {
      if (doc.found && doc._id && doc._source) out.set(doc._id, doc._source);
    }
    return out;
  }

  /**
   * Applies a batch as one bulk request. `external_gte` makes a repeated or
   * out-of-order write harmless: an older document never replaces a newer one.
   */
  async bulk(operations: OpenSearchBulkOperation[]): Promise<OpenSearchBulkResult> {
    if (operations.length === 0) return { indexed: 0, deleted: 0, conflicts: 0 };
    const lines: string[] = [];
    for (const operation of operations) {
      const meta =
        operation.type === 'index'
          ? { index: { _index: operation.index, _id: operation.id, version: operation.version, version_type: 'external_gte' } }
          : { delete: { _index: operation.index, _id: operation.id, version: operation.version, version_type: 'external_gte' } };
      lines.push(JSON.stringify(meta));
      if (operation.type === 'index') lines.push(JSON.stringify(operation.document));
    }

    const response = await this.call(
      'POST',
      '/_bulk',
      `${lines.join('\n')}\n`,
      this.config?.bulkTimeoutMs ?? 10_000,
      'application/x-ndjson',
    );
    if (response.status !== 200) throw new OpenSearchBulkError(`OpenSearch bulk returned HTTP ${response.status}.`);

    const parsed = parseJson(response.body) as {
      items?: Array<Record<string, { status?: number }>>;
    };
    const result: OpenSearchBulkResult = { indexed: 0, deleted: 0, conflicts: 0 };
    for (const item of parsed.items ?? []) {
      for (const [action, outcome] of Object.entries(item)) {
        const status = outcome?.status ?? 0;
        if (status >= 200 && status < 300) {
          if (action === 'delete') result.deleted += 1;
          else result.indexed += 1;
        } else if (status === 404 && action === 'delete') {
          // Already absent: a delete is idempotent.
          result.deleted += 1;
        } else if (status === 409) {
          // A newer version is already indexed.
          result.conflicts += 1;
        } else {
          throw new OpenSearchBulkError(`OpenSearch bulk item failed with HTTP ${status}.`);
        }
      }
    }
    return result;
  }

  /** Wraps a call with the circuit breaker. Only transport failures count. */
  private async call(
    method: OpenSearchRequest['method'],
    path: string,
    body: string | undefined,
    timeoutMs: number,
    contentType?: string,
  ): Promise<OpenSearchResponse> {
    if (!this.requester) throw new OpenSearchUnavailableError('OpenSearch is not configured.');
    if (this.isCircuitOpen()) throw new OpenSearchUnavailableError('OpenSearch circuit is open.');

    try {
      const response = await this.requester({ method, path, body, timeoutMs, contentType });
      this.failures = 0;
      this.openUntil = 0;
      return response;
    } catch (error) {
      this.failures += 1;
      if (this.failures >= (this.config?.failureThreshold ?? 5)) {
        this.openUntil = Date.now() + (this.config?.cooldownMs ?? 30_000);
        this.logger.warn(`search.client.circuit_open failures=${this.failures}`);
      }
      const reason = error instanceof Error ? error.message : 'unknown transport error';
      throw new OpenSearchUnavailableError(`OpenSearch request failed: ${reason}`);
    }
  }
}

function parseJson(body: string): Record<string, unknown> {
  try {
    return JSON.parse(body) as Record<string, unknown>;
  } catch {
    throw new OpenSearchUnavailableError('OpenSearch returned a body that is not JSON.');
  }
}

/**
 * The production transport. It is a function of the config so the basic
 * credential is computed once; no URL, header or body is ever logged.
 */
function nodeRequester(config: OpenSearchConfig): OpenSearchRequester {
  const authorization =
    config.username !== null && config.password !== null
      ? `Basic ${Buffer.from(`${config.username}:${config.password}`, 'utf8').toString('base64')}`
      : null;

  return ({ method, path, body, timeoutMs, contentType }) =>
    new Promise<OpenSearchResponse>((resolve, reject) => {
      const url = new URL(path, config.url);
      const headers: Record<string, string | number> = { accept: 'application/json' };
      if (authorization !== null) headers.authorization = authorization;
      if (body !== undefined) {
        headers['content-type'] = contentType ?? 'application/json';
        headers['content-length'] = Buffer.byteLength(body);
      }

      const options: RequestOptions = {
        method,
        headers,
        timeout: timeoutMs,
        rejectUnauthorized: !config.tlsInsecure,
        ...(config.ca === null ? {} : { ca: config.ca }),
      };

      const onResponse = (response: import('node:http').IncomingMessage) => {
        let responseBody = '';
        response.setEncoding('utf8');
        response.on('data', (chunk: string) => {
          responseBody += chunk;
        });
        response.on('end', () => resolve({ status: response.statusCode ?? 0, body: responseBody }));
      };

      const request =
        url.protocol === 'https:'
          ? httpsRequest(url, options, onResponse)
          : httpRequest(url, options, onResponse);

      request.on('timeout', () => request.destroy(new Error('OpenSearch request timed out.')));
      request.on('error', reject);
      if (body !== undefined) request.write(body);
      request.end();
    });
}
