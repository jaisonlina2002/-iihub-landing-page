'use client';

import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';

import { API_BASE_URL } from '@/shared/api-client/client';
import type { NotificationItem } from '@/features/notification/api/notifications';
import { handleSessionEnded, SESSION_ENDED_EVENT } from '@/shared/session/session-ended';

/** live: pushes arrive. reconnecting: the socket dropped and figures refresh by polling. */
export type LiveStatus = 'connecting' | 'live' | 'reconnecting';

/** While the socket is down, the dashboard re-reads its figures this often. */
export const POLL_FALLBACK_MS = 30_000;
/** Pushes arriving this close together cause one re-read, not several. */
export const REFRESH_DEBOUNCE_MS = 400;

/**
 * Keeps the organisation dashboard live. The server pushes `dashboard:changed`
 * whenever the account's figures move (a like, review, reshare, follow or
 * publish - from Postgres, whichever code path caused it) and
 * `notification:new` for the admin's own notifications. Both trigger one
 * debounced re-read of GET /api/org/dashboard; the push itself never carries
 * figures. If the socket drops, the figures are polled until it is back.
 */
export function useDashboardLive({
  enabled,
  onChange,
  onNotification,
}: {
  enabled: boolean;
  onChange: () => void;
  onNotification?: (item: NotificationItem) => void;
}): LiveStatus {
  const [status, setStatus] = useState<LiveStatus>('connecting');
  // Latest callbacks without reconnecting the socket when they change.
  const changeRef = useRef(onChange);
  const notifyRef = useRef(onNotification);
  changeRef.current = onChange;
  notifyRef.current = onNotification;

  useEffect(() => {
    if (!enabled) return;

    let debounce: ReturnType<typeof setTimeout> | null = null;
    let poll: ReturnType<typeof setInterval> | null = null;

    const refresh = () => {
      if (debounce) clearTimeout(debounce);
      debounce = setTimeout(() => changeRef.current(), REFRESH_DEBOUNCE_MS);
    };
    const startPolling = () => {
      if (!poll) poll = setInterval(() => changeRef.current(), POLL_FALLBACK_MS);
    };
    const stopPolling = () => {
      if (poll) clearInterval(poll);
      poll = null;
    };

    const socket: Socket = io(API_BASE_URL, {
      path: '/socket.io',
      withCredentials: true,
      transports: ['websocket', 'polling'],
    });

    socket.on('connect', () => {
      setStatus('live');
      stopPolling();
      // Anything missed while disconnected.
      refresh();
    });
    const down = () => {
      setStatus('reconnecting');
      startPolling();
    };
    socket.on('disconnect', down);
    // This session was ended from another device: leave for the sign-in page now.
    socket.on(SESSION_ENDED_EVENT, handleSessionEnded);
    socket.on('connect_error', down);
    socket.on('dashboard:changed', refresh);
    socket.on('notification:new', (payload: { latest?: NotificationItem | null }) => {
      if (payload?.latest) notifyRef.current?.(payload.latest);
      refresh();
    });

    return () => {
      if (debounce) clearTimeout(debounce);
      stopPolling();
      socket.disconnect();
    };
  }, [enabled]);

  return status;
}
