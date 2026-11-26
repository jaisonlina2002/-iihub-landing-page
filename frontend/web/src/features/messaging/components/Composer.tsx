'use client';

import { SendHorizontal } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

import { MESSAGE_MAX } from '@/features/messaging/api/messaging';

/**
 * The message box at the bottom of a thread. It sits in the thread's flex
 * column (never position:fixed), so when the phone keyboard opens and the
 * viewport shrinks, the box stays right above the keyboard; the bottom padding
 * keeps it clear of the home indicator. It grows to five lines, then scrolls.
 * Enter sends, Shift+Enter is a new line.
 */
export default function Composer({
  onSend,
  disabled,
  placeholder = 'Write a message…',
}: {
  onSend: (body: string) => void;
  disabled?: boolean;
  placeholder?: string;
}) {
  const [text, setText] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  const id = useId();

  // Grow with the text, up to about five lines.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }, [text]);

  const send = () => {
    const body = text.trim();
    if (!body || disabled) return;
    onSend(body);
    setText('');
    box.current?.focus();
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
      className="sticky bottom-0 z-10 flex min-w-0 shrink-0 items-end gap-2 border-t border-slate-200 bg-white px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3"
    >
      <label htmlFor={id} className="sr-only">
        Message
      </label>
      <textarea
        id={id}
        ref={box}
        rows={1}
        value={text}
        maxLength={MESSAGE_MAX}
        disabled={disabled}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            send();
          }
        }}
        placeholder={placeholder}
        enterKeyHint="send"
        className="min-h-[44px] min-w-0 flex-1 resize-none rounded-2xl border border-slate-200 bg-[#f8fafc] px-4 py-2.5 text-[15px] leading-6 text-ink outline-none placeholder:text-slate-400 focus:border-primary focus:bg-white disabled:opacity-60"
      />
      <button
        type="submit"
        disabled={disabled || text.trim() === ''}
        aria-label="Send"
        className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-primary text-white transition-colors hover:bg-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-40"
      >
        <SendHorizontal className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
      </button>
    </form>
  );
}
