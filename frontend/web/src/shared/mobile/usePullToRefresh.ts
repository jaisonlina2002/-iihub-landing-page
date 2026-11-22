'use client';

import { useEffect, useRef, useState } from 'react';

/** How far (in pixels, after resistance) the page must be pulled before letting go refreshes. */
export const PULL_THRESHOLD = 64;
/** The most the page can be pulled. */
export const PULL_MAX = 96;
/** The finger moves twice as far as the page does. */
const RESISTANCE = 0.5;
/** A refresh is shown for at least this long, so a fast one does not flicker. */
export const MIN_REFRESH_MS = 600;

export type PullState = 'idle' | 'pulling' | 'ready' | 'refreshing';

export interface PullToRefresh {
  /** How far the page is pulled down now, in pixels (0 when idle). While refreshing it holds at the threshold. */
  distance: number;
  state: PullState;
}

/**
 * Pull down from the top of the page to refresh, on a touch screen. It only starts when the page is
 * scrolled to the very top and the finger moves mostly down, so normal scrolling, sideways swipes
 * (the filter pills) and long presses are left alone. While it is on it also stops the browser's own
 * pull-to-refresh, so the two do not fight.
 *
 * `onRefresh` should resolve when the new content is in. Nothing happens when `disabled` (a card is
 * open over the page, for example).
 */
export function usePullToRefresh({ onRefresh, disabled = false }: { onRefresh: () => Promise<unknown> | void; disabled?: boolean }): PullToRefresh {
  const [distance, setDistance] = useState(0);
  const [state, setState] = useState<PullState>('idle');
  const refreshRef = useRef(onRefresh);
  refreshRef.current = onRefresh;
  const busy = useRef(false);

  useEffect(() => {
    if (disabled) return undefined;

    let startX = 0;
    let startY = 0;
    let tracking = false;
    let decided = false;
    let current = 0;

    const reset = () => {
      tracking = false;
      decided = false;
      current = 0;
      setDistance(0);
      setState('idle');
    };

    const onStart = (event: TouchEvent) => {
      if (busy.current || event.touches.length !== 1 || window.scrollY > 0) return;
      startX = event.touches[0]!.clientX;
      startY = event.touches[0]!.clientY;
      tracking = true;
      decided = false;
    };

    const onMove = (event: TouchEvent) => {
      if (!tracking || busy.current) return;
      const touch = event.touches[0]!;
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      if (!decided) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        // Mostly sideways, or upwards: not a pull. Leave it to the page.
        if (Math.abs(dx) > Math.abs(dy) || dy < 0) {
          tracking = false;
          return;
        }
        decided = true;
      }
      if (window.scrollY > 0) {
        reset();
        return;
      }
      if (event.cancelable) event.preventDefault();
      current = Math.min(PULL_MAX, Math.max(0, dy * RESISTANCE));
      setDistance(current);
      setState(current >= PULL_THRESHOLD ? 'ready' : 'pulling');
    };

    const onEnd = () => {
      if (!tracking) return;
      const pulled = current;
      tracking = false;
      decided = false;
      if (pulled < PULL_THRESHOLD) {
        reset();
        return;
      }
      busy.current = true;
      setDistance(PULL_THRESHOLD);
      setState('refreshing');
      const started = Date.now();
      Promise.resolve()
        .then(() => refreshRef.current())
        .catch(() => undefined)
        .then(() => new Promise<void>((resolve) => setTimeout(resolve, Math.max(0, MIN_REFRESH_MS - (Date.now() - started)))))
        .finally(() => {
          busy.current = false;
          current = 0;
          setDistance(0);
          setState('idle');
        });
    };

    document.addEventListener('touchstart', onStart, { passive: true });
    document.addEventListener('touchmove', onMove, { passive: false });
    document.addEventListener('touchend', onEnd);
    document.addEventListener('touchcancel', reset);
    const root = document.documentElement;
    const previous = root.style.overscrollBehaviorY;
    root.style.overscrollBehaviorY = 'contain';
    return () => {
      document.removeEventListener('touchstart', onStart);
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('touchend', onEnd);
      document.removeEventListener('touchcancel', reset);
      root.style.overscrollBehaviorY = previous;
    };
  }, [disabled]);

  return { distance, state };
}
