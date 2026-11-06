'use client';

import { useEffect } from 'react';
import { io, type Socket } from 'socket.io-client';

import { API_BASE_URL } from '@/lib/api/client';
import type { NotificationItem } from '@/lib/api/notifications';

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

    return () => {
      socket.disconnect();
    };
  }, [onNew, onCount, onStatus]);
}
