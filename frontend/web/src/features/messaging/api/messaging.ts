import { API_BASE_URL, apiClient } from '../../../shared/api-client/client';

/**
 * Calls to messaging-service (backend/apps/messaging-service). Sends go over
 * HTTPS with a client-generated id, so a retry after a network flap returns
 * the first message instead of a duplicate; live updates arrive on the
 * existing socket (useChatSocket).
 */

export type ConversationState = 'request' | 'open' | 'declined' | 'expired';
export type MessageMode = 'open' | 'request' | 'refuse';

export const PURPOSES = [
  { id: 'project_review', label: 'Project review' },
  { id: 'technical_guidance', label: 'Technical guidance' },
  { id: 'internship_enquiry', label: 'Internship enquiry' },
  { id: 'collaboration', label: 'Collaboration' },
  { id: 'investment_pitch', label: 'Investment pitch' },
] as const;
export type Purpose = (typeof PURPOSES)[number]['id'];

export const DECLINE_OPTIONS = [
  { id: 'not_now', label: 'Not now' },
  { id: 'not_a_fit', label: 'Not a fit' },
  { id: 'point_elsewhere', label: 'Point me elsewhere' },
] as const;
export type DeclineReason = (typeof DECLINE_OPTIONS)[number]['id'];

export const REPORT_REASONS = [
  { id: 'spam', label: 'Spam' },
  { id: 'scam', label: 'Scam or asking for money' },
  { id: 'harassment', label: 'Harassment' },
  { id: 'child_safety', label: 'A child’s safety' },
  { id: 'ip_theft', label: 'Copying someone’s work' },
  { id: 'other', label: 'Something else' },
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number]['id'];

export const CHAT_FILE_MAX_BYTES = 20 * 1024 * 1024;
export const CHAT_DOC_EXTENSIONS = ['pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'txt', 'rtf', 'odt', 'odp', 'ods', 'csv'] as const;
export const CHAT_IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'gif'] as const;

export const MESSAGE_MAX = 2000;
export const REQUEST_ASK_MAX = 300;
/** Keep in step with the backend edit window. */
export const MESSAGE_EDIT_WINDOW_MS = 60_000;

export function purposeLabel(id: string | null | undefined): string | null {
  return PURPOSES.find((p) => p.id === id)?.label ?? null;
}

export interface ChatPerson {
  id: string;
  name: string;
  username: string | null;
  avatarUrl: string | null;
  deleted: boolean;
}

export interface ChatAttachment {
  id: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  mine: boolean;
  clientMsgId: string | null;
  kind: 'text' | 'notice';
  body: string;
  flags: string[];
  held: boolean;
  createdAt: string;
  /** Files shared with this message. */
  attachments?: ChatAttachment[];
  /** The sender edited this message inside the 60-second window. */
  edited?: boolean;
  /** Unsent for everyone (body is a placeholder). */
  deleted?: boolean;
  /** Client-only: still on its way, or failed to send. */
  pending?: 'sending' | 'failed';
}

export interface InboxItem {
  id: string;
  state: ConversationState;
  purpose: string | null;
  requestToMe: boolean;
  other: ChatPerson;
  lastMessage: { body: string; mine: boolean; kind: string; at: string } | null;
  unread: number;
  lastMessageAt: string | null;
}

export interface TrustFact {
  kind: string;
  label: string;
}

export type ContextCard =
  | { type: 'post'; id: string; available: true; title: string; postType: string }
  | { type: 'post'; id: string; available: false };

export interface ReplyWindow {
  replyDays: number;
  weeklySlots: number;
  slotsLeft: number;
  opensAgain: string | null;
}

export interface ThreadHeader {
  id: string;
  state: ConversationState;
  purpose: string | null;
  declineReason: string | null;
  requestToMe: boolean;
  initiatedByMe: boolean;
  createdAt: string;
  canReply: boolean;
  other: ChatPerson;
  otherReadUpTo: string | null;
  trust: TrustFact[];
  context: ContextCard | null;
  online: boolean | null;
  replyWindow: ReplyWindow | null;
}

export interface ThreadPage {
  conversation: ThreadHeader;
  messages: ChatMessage[];
  olderCursor: string | null;
}

export interface CanMessage {
  mode: MessageMode;
  conversationId: string | null;
  state: ConversationState | null;
  replyWindow: ReplyWindow | null;
}

export interface MessagingSettings {
  dmPolicy: 'connections' | 'verified';
  showPresence: boolean;
  emailAlerts: boolean;
  replyWindowEnabled: boolean;
  replyDays: number;
  weeklySlots: number;
  readReceipts: boolean;
  typingIndicators: boolean;
  suggestions: boolean;
  nudges: boolean;
  focusedInbox: boolean;
  postContext: boolean;
  senderScope: 'connections' | 'ecosystem';
  autoArchiveDays: 0 | 30 | 60 | 90;
  isMentor: boolean;
}

const BASE = '/api/messaging';

/** A fresh id for one send; reused on every retry of that same send. */
export function newClientMsgId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  // Older browsers: RFC 4122 v4 from Math.random (only used as an idempotency key).
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export async function fetchInbox(cursor?: string | null): Promise<{ items: InboxItem[]; nextCursor: string | null }> {
  const { data } = await apiClient.get(`${BASE}/conversations`, { params: cursor ? { cursor } : undefined });
  return { items: Array.isArray(data?.items) ? data.items : [], nextCursor: data?.nextCursor ?? null };
}

export async function fetchThread(id: string, opts: { before?: string; after?: string } = {}): Promise<ThreadPage> {
  const { data } = await apiClient.get(`${BASE}/conversations/${id}`, { params: opts });
  return data as ThreadPage;
}

export async function startConversation(input: {
  userId: string;
  clientMsgId: string;
  body: string;
  purpose?: Purpose;
  contextPostId?: string;
}): Promise<{ conversationId: string; message: ChatMessage; state: ConversationState }> {
  const { data } = await apiClient.post(`${BASE}/conversations`, input);
  return data;
}

export async function sendMessage(
  conversationId: string,
  clientMsgId: string,
  body: string,
  attachmentIds: string[] = [],
): Promise<ChatMessage> {
  const { data } = await apiClient.post(`${BASE}/conversations/${conversationId}/messages`, { clientMsgId, body, attachmentIds });
  return data as ChatMessage;
}

export async function uploadChatAttachment(conversationId: string, file: File): Promise<ChatAttachment> {
  const form = new FormData();
  form.append('file', file);
  const { data } = await apiClient.post(`${BASE}/conversations/${conversationId}/attachments`, form);
  return data.attachment as ChatAttachment;
}

export function chatAttachmentUrl(conversationId: string, attachmentId: string): string {
  return `${API_BASE_URL}${BASE}/conversations/${conversationId}/attachments/${attachmentId}/file`;
}

export async function editMessage(conversationId: string, messageId: string, body: string): Promise<ChatMessage> {
  const { data } = await apiClient.patch(`${BASE}/conversations/${conversationId}/messages/${messageId}`, { body });
  return data as ChatMessage;
}

export async function deleteMessage(
  conversationId: string,
  messageId: string,
  scope: 'for_me' | 'for_everyone',
): Promise<{ messageId: string; scope: 'for_me' | 'for_everyone' }> {
  const { data } = await apiClient.delete(`${BASE}/conversations/${conversationId}/messages/${messageId}`, { data: { scope } });
  return data;
}

export async function sendTyping(conversationId: string, typing: boolean): Promise<void> {
  await apiClient.post(`${BASE}/conversations/${conversationId}/typing`, { typing });
}

export async function markRead(conversationId: string, upToId: string): Promise<number> {
  const { data } = await apiClient.post(`${BASE}/conversations/${conversationId}/read`, { upToId });
  return typeof data?.unread === 'number' ? data.unread : 0;
}

export const clearChat = (id: string) => apiClient.post(`${BASE}/conversations/${id}/clear`);
export const toggleMute = (id: string) => apiClient.post(`${BASE}/conversations/${id}/mute`);
export const toggleArchive = (id: string) => apiClient.post(`${BASE}/conversations/${id}/archive`);
export const acceptRequest = (id: string) => apiClient.post(`${BASE}/conversations/${id}/accept`);
export const declineRequest = (id: string, reason: DeclineReason) => apiClient.post(`${BASE}/conversations/${id}/decline`, { reason });
export const reportConversation = (id: string, reason: ReportReason, note?: string) =>
  apiClient.post(`${BASE}/conversations/${id}/report`, { reason, note: note || undefined });
export const blockFromChat = (id: string) => apiClient.post(`${BASE}/conversations/${id}/block`);

export async function fetchUnread(): Promise<number> {
  const { data } = await apiClient.get(`${BASE}/unread`);
  return typeof data?.count === 'number' ? data.count : 0;
}

export async function fetchCanMessage(userId: string): Promise<CanMessage> {
  const { data } = await apiClient.get(`${BASE}/can-message/${userId}`);
  return data as CanMessage;
}

export async function fetchMessagingSettings(): Promise<MessagingSettings> {
  const { data } = await apiClient.get(`${BASE}/settings`);
  return data as MessagingSettings;
}

export async function saveMessagingSettings(patch: Partial<Omit<MessagingSettings, 'isMentor'>>): Promise<MessagingSettings> {
  const { data } = await apiClient.patch(`${BASE}/settings`, patch);
  return data as MessagingSettings;
}

export const heartbeat = () => apiClient.post(`${BASE}/heartbeat`).catch(() => undefined);

/** "2:05 pm" today, "Mon" this week, else "12 Nov". */
export function shortTime(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  const days = (now.getTime() - d.getTime()) / 86_400_000;
  if (days < 6) return d.toLocaleDateString('en-IN', { weekday: 'short' });
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}
