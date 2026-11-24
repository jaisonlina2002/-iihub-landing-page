import { RefreshCw } from 'lucide-react';

import { PULL_THRESHOLD, type PullToRefresh } from '@/shared/mobile/usePullToRefresh';

/**
 * The pull-down loader. It sits in the flow at the top of the page and grows as the page is pulled,
 * so the content moves down with the finger; the arrow turns with the pull, and spins while the
 * refresh runs. Screen readers hear the state in words.
 */
export default function PullToRefreshIndicator({ pull }: { pull: PullToRefresh }) {
  const { distance, state } = pull;
  const progress = Math.min(1, distance / PULL_THRESHOLD);
  const label = state === 'refreshing' ? 'Refreshing…' : state === 'ready' ? 'Release to refresh' : state === 'pulling' ? 'Pull to refresh' : '';

  return (
    <div
      data-testid="pull-indicator"
      data-state={state}
      aria-live="polite"
      role="status"
      style={{ height: distance, transition: state === 'pulling' || state === 'ready' ? 'none' : 'height 200ms ease' }}
      className="flex items-end justify-center overflow-hidden"
    >
      {state === 'idle' ? null : (
        <span className="mb-2 flex items-center gap-2 text-xs font-semibold text-muted">
          <span
            aria-hidden="true"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-primary shadow-card"
            style={{ opacity: Math.max(0.35, progress) }}
          >
            <RefreshCw
              className={`h-4 w-4 ${state === 'refreshing' ? 'animate-spin' : ''}`}
              style={state === 'refreshing' ? undefined : { transform: `rotate(${progress * 270}deg)` }}
              strokeWidth={2.4}
            />
          </span>
          <span>{label}</span>
        </span>
      )}
    </div>
  );
}
