'use client';

import { useEffect, useRef } from 'react';
import { io, type Socket } from 'socket.io-client';

import { API_BASE_URL } from '@/shared/api-client/client';
import type { ChatMessage, ConversationState } from '@/features/messaging/api/messaging';

/** Live events from messaging-service, on the user's existing notifications room. */
export interface ChatHandlers {
  onMessage?: (message: ChatMessage) => void;
  onRead?: (event: { conversationId: string; userId: string; upToId: string }) => void;
  onConversation?: (event: { conversationId: string; state: ConversationState }) => void;
  /** A chat I blocked: close it (the blocked side is never told). */
  onRevoked?: (event: { conversationId: string }) => void;
  onUnread?: (count: number) => void;
  onTyping?: (event: { conversationId: string; userId: string; typing: boolean }) => void;
  onEdited?: (event: { conversationId: string; message: ChatMessage }) => void;
  onDeleted?: (event: { conversationId: string; messageId: string; message?: ChatMessage; scope?: 'for_me' | 'for_everyone' }) => void;
  /** Reconnected after a drop: fill the gap over HTTPS. */
  onReconnect?: () => void;
}

/**
 * One socket per tab for every chat listener (the bar badge, the messages
 * page), reference-counted: the last listener to leave closes it. The server
 * writes every message to the database before it emits, so a dropped socket
 * only delays delivery; on reconnect the listeners re-read over HTTPS.
 */
let shared: Socket | null = null;
const listeners = new Set<{ current: ChatHandlers }>();

function ensureSocket(): Socket {
  if (shared) return shared;
  const socket = io(API_BASE_URL, { path: '/socket.io', withCredentials: true, transports: ['websocket', 'polling'] });
  const each = (fn: (h: ChatHandlers) => void) => listeners.forEach((ref) => fn(ref.current));
  socket.on('chat:message', (m: ChatMessage) => each((h) => h.onMessage?.(m)));
  socket.on('chat:read', (e) => each((h) => h.onRead?.(e)));
  socket.on('chat:conversation', (e) => each((h) => h.onConversation?.(e)));
  socket.on('chat:revoked', (e) => each((h) => h.onRevoked?.(e)));
  socket.on('chat:unread', (e: { count: number }) => each((h) => h.onUnread?.(e.count)));
  socket.on('chat:typing', (e) => each((h) => h.onTyping?.(e)));
  socket.on('chat:edited', (e) => each((h) => h.onEdited?.(e)));
  socket.on('chat:deleted', (e) => each((h) => h.onDeleted?.(e)));
  let connectedOnce = false;
  socket.on('connect', () => {
    if (connectedOnce) each((h) => h.onReconnect?.());
    connectedOnce = true;
  });
  shared = socket;
  return socket;
}

export function useChatSocket(handlers: ChatHandlers): void {
  const ref = useRef(handlers);
  ref.current = handlers;

  useEffect(() => {
    const entry = ref;
    listeners.add(entry);
    ensureSocket();
    return () => {
      listeners.delete(entry);
      if (listeners.size === 0 && shared) {
        shared.disconnect();
        shared = null;
      }
    };
  }, []);
}
