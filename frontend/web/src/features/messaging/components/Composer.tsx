'use client';

import { Camera, FileText, Image as ImageIcon, Plus, SendHorizontal, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

import {
  CHAT_DOC_EXTENSIONS,
  CHAT_FILE_MAX_BYTES,
  CHAT_IMAGE_EXTENSIONS,
  MESSAGE_MAX,
  uploadChatAttachment,
  type ChatAttachment,
} from '@/features/messaging/api/messaging';

const extOf = (name: string) => name.slice(name.lastIndexOf('.') + 1).toLowerCase();

/**
 * The message box at the bottom of a thread. It sits in the thread's flex
 * column (never position:fixed), so the phone keyboard keeps it in view.
 * The + menu uploads a guarded document or photo before the message is sent.
 */
export default function Composer({
  conversationId,
  onSend,
  onTyping,
  disabled,
  placeholder = 'Write a message…',
}: {
  conversationId: string;
  onSend: (body: string, attachmentIds: string[]) => void;
  onTyping?: (typing: boolean) => void;
  disabled?: boolean;
  placeholder?: string;
}) {
  const [text, setText] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const docInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingRef = useRef(onTyping);
  typingRef.current = onTyping;
  const id = useId();

  const stopTyping = () => {
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = null;
    typingRef.current?.(false);
  };

  useEffect(() => () => {
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingRef.current?.(false);
  }, []);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }, [text]);

  async function pick(file: File | undefined, kind: 'document' | 'image') {
    setMenuOpen(false);
    if (!file) return;
    const allowed = kind === 'document' ? CHAT_DOC_EXTENSIONS : CHAT_IMAGE_EXTENSIONS;
    if (!(allowed as readonly string[]).includes(extOf(file.name))) {
      setError(kind === 'document' ? 'Unsupported document format.' : 'Use JPG, PNG, WEBP or GIF images.');
      return;
    }
    if (file.size > CHAT_FILE_MAX_BYTES) {
      setError('Files can be up to 20 MB.');
      return;
    }
    if (attachments.length >= 5) {
      setError('A message can carry at most 5 files.');
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const saved = await uploadChatAttachment(conversationId, file);
      setAttachments((list) => [...list, saved]);
    } catch {
      setError('That file could not be uploaded. Try another one.');
    } finally {
      setUploading(false);
    }
  }

  const send = () => {
    const body = text.trim();
    if ((!body && attachments.length === 0) || disabled || uploading) return;
    stopTyping();
    onSend(body, attachments.map((a) => a.id));
    setText('');
    setAttachments([]);
    setError(null);
    box.current?.focus();
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
      className="sticky bottom-0 z-10 flex min-w-0 shrink-0 flex-col gap-2 border-t border-slate-200 bg-white px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2"
    >
      {attachments.length ? (
        <ul className="flex flex-wrap gap-2">
          {attachments.map((file) => (
            <li key={file.id} className="flex min-w-0 max-w-full items-center gap-2 rounded-lg border border-slate-200 bg-[#f8fafc] px-2 py-1 text-xs text-slate-700">
              <FileText className="h-3.5 w-3.5 shrink-0 text-primary" strokeWidth={1.9} aria-hidden="true" />
              <span className="max-w-[140px] truncate">{file.fileName}</span>
              <button
                type="button"
                aria-label={`Remove ${file.fileName}`}
                onClick={() => setAttachments((list) => list.filter((a) => a.id !== file.id))}
                className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full hover:bg-slate-200"
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {error ? <p role="alert" className="text-xs font-medium text-rose-700">{error}</p> : null}
      <div className="flex min-w-0 items-end gap-2">
        <div className="relative shrink-0">
          <button
            type="button"
            aria-label="Add attachment"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
            className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-slate-200 text-slate-600 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
          >
            <Plus className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
          </button>
          {menuOpen ? (
            <div className="absolute bottom-full left-0 z-20 mb-2 w-40 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
              <button type="button" onClick={() => docInput.current?.click()} className="flex min-h-[44px] w-full items-center gap-2 px-3 text-sm font-semibold text-ink hover:bg-slate-50">
                <FileText className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" /> Document
              </button>
              <button type="button" onClick={() => cameraInput.current?.click()} className="flex min-h-[44px] w-full items-center gap-2 px-3 text-sm font-semibold text-ink hover:bg-slate-50">
                <Camera className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" /> Camera
              </button>
              <button type="button" onClick={() => photoInput.current?.click()} className="flex min-h-[44px] w-full items-center gap-2 px-3 text-sm font-semibold text-ink hover:bg-slate-50">
                <ImageIcon className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" /> Photo
              </button>
            </div>
          ) : null}
          <input ref={docInput} type="file" accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.rtf,.odt,.odp,.ods,.csv" hidden onChange={(e) => void pick(e.target.files?.[0], 'document')} />
          <input ref={cameraInput} type="file" accept="image/*" capture="environment" hidden onChange={(e) => void pick(e.target.files?.[0], 'image')} />
          <input ref={photoInput} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={(e) => void pick(e.target.files?.[0], 'image')} />
        </div>
        <label htmlFor={id} className="sr-only">Message</label>
        <textarea
          id={id}
          ref={box}
          rows={1}
          value={text}
          maxLength={MESSAGE_MAX}
          disabled={disabled}
          onChange={(event) => {
            setText(event.target.value);
            if (typingTimer.current) clearTimeout(typingTimer.current);
            typingRef.current?.(true);
            typingTimer.current = setTimeout(() => typingRef.current?.(false), 2500);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              send();
            }
          }}
          placeholder={uploading ? 'Uploading…' : placeholder}
          enterKeyHint="send"
          className="min-h-[44px] min-w-0 flex-1 resize-none rounded-2xl border border-slate-200 bg-[#f8fafc] px-4 py-2.5 text-[15px] leading-6 text-ink outline-none placeholder:text-slate-400 focus:border-primary focus:bg-white disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={disabled || uploading || (!text.trim() && attachments.length === 0)}
          aria-label="Send"
          className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-primary text-white transition-colors hover:bg-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-40"
        >
          <SendHorizontal className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
        </button>
      </div>
    </form>
  );
}
