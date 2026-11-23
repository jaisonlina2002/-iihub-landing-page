import { readFileSync } from 'node:fs';

/** Defaults chosen for a private, single-node staging cluster. */
export const OPENSEARCH_DEFAULT_TIMEOUT_MS = 2_000;
export const OPENSEARCH_DEFAULT_BULK_TIMEOUT_MS = 10_000;
export const OPENSEARCH_DEFAULT_FAILURE_THRESHOLD = 5;
export const OPENSEARCH_DEFAULT_COOLDOWN_MS = 30_000;
export const OPENSEARCH_DEFAULT_INDEX_PREFIX = 'i2hub';
export const OPENSEARCH_DEFAULT_REPLICAS = 1;

const PREFIX = /^[a-z][a-z0-9-]{1,30}$/;

/**
 * Settings for the OpenSearch copy of the searchable data.
 *
 * PostgreSQL stays the source of truth; this client only ever writes to and
 * reads from the copy. The URL is unset in development and in unit tests, and
 * the whole engine path is then off (search still answers from PostgreSQL).
 */
export interface OpenSearchConfig {
  /** Base URL, without a trailing slash and without a path. */
  url: string;
  username: string | null;
  password: string | null;
  /** Per-request limit for reads and health checks. */
  timeoutMs: number;
  /** Bulk writes carry a batch, so they get a longer limit. */
  bulkTimeoutMs: number;
  /** Consecutive failures before the circuit opens. */
  failureThreshold: number;
  /** How long the open circuit refuses calls before trying again. */
  cooldownMs: number;
  /**
   * Skip certificate verification. Staging uses the image's demo
   * certificate; production must supply a real CA and leave this off.
   */
  tlsInsecure: boolean;
  /** PEM contents for a private CA, when one is mounted. */
  ca: string | null;
  /** First part of every index and alias name, e.g. `i2hub-people-v1`. */
  indexPrefix: string;
  /** Replica count for each search index. Single-node staging uses 0. */
  replicas: number;
}

function wholeNumber(raw: string | undefined, name: string, fallback: number, min: number, max: number): number {
  const value = (raw ?? '').trim();
  if (value === '') return fallback;
  if (!/^\d+$/.test(value)) throw new Error(`${name} must be a whole number; got "${raw}".`);
  const number = Number(value);
  if (number < min || number > max) throw new Error(`${name} must be between ${min} and ${max}; got ${number}.`);
  return number;
}

function flag(raw: string | undefined, name: string): boolean {
  const value = (raw ?? '').trim().toLowerCase();
  if (value === '' || value === '0' || value === 'false') return false;
  if (value === '1' || value === 'true') return true;
  throw new Error(`${name} must be true or false; got "${raw}".`);
}

/**
 * Parses the environment once at start-up, or returns null when the engine is
 * off. A malformed setting is a start-up error: a search client that silently
 * points at the wrong cluster is worse than one that refuses to boot.
 */
export function openSearchConfig(env: NodeJS.ProcessEnv = process.env): OpenSearchConfig | null {
  const rawUrl = (env.OPENSEARCH_URL ?? '').trim();
  if (rawUrl === '') return null;

  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error('OPENSEARCH_URL must be a valid URL.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('OPENSEARCH_URL must use http or https.');
  }
  if (url.search !== '' || url.hash !== '') {
    throw new Error('OPENSEARCH_URL must not carry a query string or fragment.');
  }
  if (url.pathname !== '/' && url.pathname !== '') {
    throw new Error('OPENSEARCH_URL must not carry a path.');
  }

  const urlUser = decodeURIComponent(url.username);
  const urlPassword = decodeURIComponent(url.password);
  const envUser = (env.OPENSEARCH_USERNAME ?? '').trim();
  const envPassword = env.OPENSEARCH_PASSWORD ?? '';
  if ((envUser === '') !== (envPassword === '')) {
    throw new Error('Set both OPENSEARCH_USERNAME and OPENSEARCH_PASSWORD, or neither.');
  }

  const username = envUser || urlUser || null;
  const password = envPassword || urlPassword || null;
  if ((username === null) !== (password === null)) {
    throw new Error('OpenSearch credentials need both a username and a password.');
  }

  const prefix = (env.OPENSEARCH_INDEX_PREFIX ?? OPENSEARCH_DEFAULT_INDEX_PREFIX).trim();
  if (!PREFIX.test(prefix)) {
    throw new Error('OPENSEARCH_INDEX_PREFIX must be 2-31 lower-case letters, digits or dashes, and start with a letter.');
  }

  const caPath = (env.OPENSEARCH_CA_PATH ?? '').trim();
  let ca: string | null = null;
  if (caPath !== '') {
    try {
      ca = readFileSync(caPath, 'utf8');
    } catch {
      throw new Error('OPENSEARCH_CA_PATH does not point at a readable certificate.');
    }
  }

  return {
    url: url.origin,
    username,
    password,
    timeoutMs: wholeNumber(env.OPENSEARCH_TIMEOUT_MS, 'OPENSEARCH_TIMEOUT_MS', OPENSEARCH_DEFAULT_TIMEOUT_MS, 100, 30_000),
    bulkTimeoutMs: wholeNumber(
      env.OPENSEARCH_BULK_TIMEOUT_MS,
      'OPENSEARCH_BULK_TIMEOUT_MS',
      OPENSEARCH_DEFAULT_BULK_TIMEOUT_MS,
      100,
      60_000,
    ),
    failureThreshold: wholeNumber(
      env.OPENSEARCH_FAILURE_THRESHOLD,
      'OPENSEARCH_FAILURE_THRESHOLD',
      OPENSEARCH_DEFAULT_FAILURE_THRESHOLD,
      1,
      100,
    ),
    cooldownMs: wholeNumber(env.OPENSEARCH_COOLDOWN_MS, 'OPENSEARCH_COOLDOWN_MS', OPENSEARCH_DEFAULT_COOLDOWN_MS, 1_000, 600_000),
    tlsInsecure: flag(env.OPENSEARCH_TLS_INSECURE, 'OPENSEARCH_TLS_INSECURE'),
    ca,
    indexPrefix: prefix,
    replicas: wholeNumber(env.OPENSEARCH_REPLICAS, 'OPENSEARCH_REPLICAS', OPENSEARCH_DEFAULT_REPLICAS, 0, 5),
  };
}

/** A log-safe description: the URL and user, never the password. */
export function describeOpenSearchConfig(config: OpenSearchConfig): string {
  return `${config.url} (user=${config.username ?? 'none'}, prefix=${config.indexPrefix}, tlsInsecure=${config.tlsInsecure}, replicas=${config.replicas})`;
}
