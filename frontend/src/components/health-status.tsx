'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  API_BASE_URL,
  checkHealth,
  summariseChecks,
  type HealthPayload,
} from '@/lib/api';
import { getErrorMessage } from '@/lib/api/client';
import { isDisplaySafe } from '@/lib/api/user-message';

type CheckPhase = 'idle' | 'checking' | 'ok' | 'error';

interface CheckState {
  phase: CheckPhase;
  latencyMs?: number;
  /** Error text shown in red when `phase === 'error'`. */
  message?: string;
  /** Extra success detail, e.g. the resolved target URL. */
  detail?: string;
}

interface ProxyHealthBody {
  ok?: boolean;
  error?: string;
  target?: string;
  payload?: HealthPayload;
}

/** Direct probe: Axios → `NEXT_PUBLIC_API_URL/health`. */
async function probeDirect(): Promise<CheckState> {
  const result = await checkHealth();

  if (!result.ok) {
    return {
      phase: 'error',
      latencyMs: result.latencyMs,
      message: result.error,
    };
  }

  const service = result.payload?.service ?? 'unknown service';
  const checks = summariseChecks(result.payload);

  return {
    phase: 'ok',
    latencyMs: result.latencyMs,
    detail: checks
      ? `${service} · ${checks}`
      : `${service} · ${result.payload?.status}`,
  };
}

/** Same-origin probe: fetch → Next.js `/api/health` proxy. */
async function probeViaProxy(): Promise<CheckState> {
  const startedAt = Date.now();
  const latency = () => Date.now() - startedAt;

  try {
    const response = await fetch('/api/health', {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });

    let body: ProxyHealthBody = {};
    try {
      body = (await response.json()) as ProxyHealthBody;
    } catch {
      return {
        phase: 'error',
        latencyMs: latency(),
        message: 'The health check got an unexpected answer. Please try again.',
      };
    }

    if (!response.ok || !body.ok) {
      const errorText =
        typeof body.error === 'string' && isDisplaySafe(body.error)
          ? body.error
          : 'The health check could not be completed. Please try again.';
      return {
        phase: 'error',
        latencyMs: latency(),
        message: errorText,
      };
    }

    const checks = summariseChecks(body.payload);

    return {
      phase: 'ok',
      latencyMs: latency(),
      detail: checks
        ? `${checks} · target ${body.target}`
        : `target ${body.target}`,
    };
  } catch (error) {
    return {
      phase: 'error',
      latencyMs: latency(),
      message: getErrorMessage(error),
    };
  }
}

const STATUS_LABEL: Record<CheckPhase, string> = {
  idle: 'Not checked',
  checking: 'Checking…',
  ok: 'Connected',
  error: 'Failed',
};

function StatusDot({ phase }: { phase: CheckPhase }) {
  const colour =
    phase === 'ok'
      ? 'bg-emerald-500'
      : phase === 'error'
        ? 'bg-red-500'
        : phase === 'checking'
          ? 'bg-amber-400 animate-pulse'
          : 'bg-gray-300';

  return (
    <span
      className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${colour}`}
      aria-hidden="true"
    />
  );
}

interface RowProps {
  label: string;
  description: string;
  state: CheckState;
}

function CheckRow({ label, description, state }: RowProps) {
  const statusColour =
    state.phase === 'ok'
      ? 'text-emerald-600'
      : state.phase === 'error'
        ? 'text-red-600'
        : 'text-gray-500';

  return (
    <li className="flex items-start gap-3 border-b border-gray-100 py-3 last:border-b-0">
      <span className="mt-1.5">
        <StatusDot phase={state.phase} />
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <p className="text-sm font-medium text-gray-900">{label}</p>
          <p className={`text-xs font-semibold ${statusColour}`}>
            {STATUS_LABEL[state.phase]}
            {typeof state.latencyMs === 'number' && state.phase !== 'checking'
              ? ` · ${state.latencyMs}ms`
              : ''}
          </p>
        </div>

        <p className="mt-0.5 break-words text-xs text-gray-500">
          {description}
        </p>

        {state.detail ? (
          <p className="mt-1 break-words text-xs text-gray-600">
            {state.detail}
          </p>
        ) : null}

        {state.message ? (
          <p className="mt-1 break-words text-xs text-red-600">
            {state.message}
          </p>
        ) : null}
      </div>
    </li>
  );
}

/**
 * Live connectivity panel for the backend health endpoint.
 *
 * Runs two probes in parallel so integration problems are easy to localise:
 * a direct Axios call to `NEXT_PUBLIC_API_URL` (exercises CORS + base URL
 * config) and a same-origin fetch to `/api/health` (exercises the Next.js
 * proxy, which never hits CORS).
 */
export default function HealthStatus() {
  const [direct, setDirect] = useState<CheckState>({ phase: 'idle' });
  const [proxy, setProxy] = useState<CheckState>({ phase: 'idle' });
  const [lastChecked, setLastChecked] = useState<string | null>(null);

  const runChecks = useCallback(async () => {
    setDirect({ phase: 'checking' });
    setProxy({ phase: 'checking' });

    const [directState, proxyState] = await Promise.all([
      probeDirect(),
      probeViaProxy(),
    ]);

    setDirect(directState);
    setProxy(proxyState);
    setLastChecked(new Date().toLocaleTimeString());
  }, []);

  useEffect(() => {
    void runChecks();
  }, [runChecks]);

  const checking = direct.phase === 'checking' || proxy.phase === 'checking';

  return (
    <section className="w-full max-w-xl rounded-xl border border-gray-200 bg-white p-5 text-left shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-gray-900">
            Backend connectivity
          </h2>
          <p className="mt-0.5 text-xs text-gray-500">
            API base URL:{' '}
            <code className="rounded bg-gray-100 px-1 py-0.5 text-gray-700">
              {API_BASE_URL}
            </code>
          </p>
        </div>

        <button
          type="button"
          onClick={() => void runChecks()}
          disabled={checking}
          className="rounded-md bg-gray-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-gray-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {checking ? 'Checking…' : 'Run checks'}
        </button>
      </header>

      <ul className="mt-3">
        <CheckRow
          label="Direct connection (Axios)"
          description={`GET ${API_BASE_URL}/health`}
          state={direct}
        />
        <CheckRow
          label="Proxy connection (Fetch)"
          description="GET /api/health via Next.js route handler"
          state={proxy}
        />
      </ul>

      <footer className="mt-3 flex items-center justify-between text-xs text-gray-400">
        <span>
          {lastChecked ? `Last checked ${lastChecked}` : 'Awaiting first check'}
        </span>
        <span>
          {direct.phase === 'ok' || proxy.phase === 'ok' ? 'Reachable' : ''}
        </span>
      </footer>
    </section>
  );
}
