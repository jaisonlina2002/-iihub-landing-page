import { type AxiosInstance } from 'axios';
import { apiClient, getErrorMessage, isApiError } from './client';

/** Payload returned by the backend's `GET /health` endpoint. */
export interface HealthPayload {
  status: string;
  service: string;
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

    return {
      ok: data?.status === 'ok',
      baseURL,
      latencyMs: Date.now() - startedAt,
      payload: data,
      error:
        data?.status === 'ok'
          ? undefined
          : `Unexpected health status: ${JSON.stringify(data)}`,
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
