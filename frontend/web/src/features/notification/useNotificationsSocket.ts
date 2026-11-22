'use client';

import { useEffect } from 'react';
import { io, type Socket } from 'socket.io-client';

import { API_BASE_URL } from '@/shared/api-client/client';
import type { NotificationItem } from '@/features/notification/api/notifications';
import { handleSessionEnded, SESSION_ENDED_EVENT } from '@/shared/session/session-ended';

export interface NotificationSocketPayload {
  count: number;
  latest?: NotificationItem | null;
}

export function useNotificationsSocket({
  onNew,
  onCount,
  onStatus,
}: {
  onNew?: (payload: NotificationSocketPayload) => void;
  onCount?: (count: number) => void;
  onStatus?: (connected: boolean) => void;
} = {}) {
  useEffect(() => {
    const socket: Socket = io(API_BASE_URL, {
      path: '/socket.io',
      withCredentials: true,
      transports: ['websocket', 'polling'],
      autoConnect: true,
    });

    socket.on('connect', () => onStatus?.(true));
    socket.on('disconnect', () => onStatus?.(false));
    socket.on('connect_error', () => onStatus?.(false));
    socket.on('notification:new', (payload: NotificationSocketPayload) => onNew?.(payload));
    socket.on('notification:count', (payload: { count: number }) => onCount?.(payload.count));
    // This session was ended from another device: leave for the sign-in page now.
    socket.on(SESSION_ENDED_EVENT, handleSessionEnded);

    return () => {
      socket.disconnect();
    };
  }, [onNew, onCount, onStatus]);
}
