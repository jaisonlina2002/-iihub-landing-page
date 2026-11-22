import { type AxiosInstance } from 'axios';
import { apiClient, getErrorMessage, isApiError } from './client';

/** A single dependency probe inside the health payload. */
export interface HealthCheckDetail {
  status: 'up' | 'down';
  latencyMs?: number;
  error?: string;
}

/** Payload returned by the backend's `GET /health` endpoint. */
export interface HealthPayload {
  status: string;
  service: string;
  timestamp?: string;
  /** Per-dependency results, e.g. postgresql / redis / mongodb. */
  checks?: Record<string, HealthCheckDetail>;
  [key: string]: unknown;
}

/** Outcome of a health probe, never throws — inspect `ok`. */
export interface HealthCheckResult {
  ok: boolean;
  /** Base URL the request was sent to. */
  baseURL: string;
  /** Round-trip time in milliseconds. */
  latencyMs: number;
  /** Present when `ok` is true. */
  payload?: HealthPayload;
  /** Present when `ok` is false. */
  error?: string;
  /** HTTP status, when the server answered at all. */
  status?: number;
}

export interface CheckHealthOptions {
  /** Abort the request, e.g. when the component unmounts. */
  signal?: AbortSignal;
}

/**
 * Builds a readable summary of the dependency probes, e.g.
 * `postgresql up · redis down · mongodb up`.
 */
export function summariseChecks(payload?: HealthPayload): string | undefined {
  const checks = payload?.checks;
  if (!checks) return undefined;

  const parts = Object.entries(checks).map(
    ([name, check]) => `${name} ${check.status}`
  );
  return parts.length > 0 ? parts.join(' · ') : undefined;
}

/** Names the failing dependencies, e.g. `redis (down: timeout)`. */
function describeFailures(payload?: HealthPayload): string {
  const checks = payload?.checks;
  if (!checks) return JSON.stringify(payload);

  const failing = Object.entries(checks)
    .filter(([, check]) => check.status !== 'up')
    .map(([name, check]) =>
      check.error
        ? `${name} (${check.status}: ${check.error})`
        : `${name} (${check.status})`
    );

  return failing.length > 0 ? failing.join(', ') : JSON.stringify(payload);
}

/**
 * Probes `GET /health` on the given client (the shared `apiClient` by
 * default) and reports latency plus a display-ready result.
 *
 * Failures are captured rather than thrown so UI code can render them
 * directly without a `try/catch`.
 */
export async function checkHealth(
  client: AxiosInstance = apiClient,
  options: CheckHealthOptions = {}
): Promise<HealthCheckResult> {
  const baseURL = (client.defaults.baseURL ?? '').replace(/\/+$/, '');
  const startedAt = Date.now();

  try {
    const { data } = await client.get<HealthPayload>('/health', {
      signal: options.signal,
    });

    const ok = data?.status === 'ok';

    return {
      ok,
      baseURL,
      latencyMs: Date.now() - startedAt,
      payload: data,
      error: ok
        ? undefined
        : `Backend reports "${data?.status}" — ${describeFailures(data)}`,
    };
  } catch (error) {
    return {
      ok: false,
      baseURL,
      latencyMs: Date.now() - startedAt,
      error: getErrorMessage(error),
      status: isApiError(error) ? error.status : undefined,
    };
  }
}
