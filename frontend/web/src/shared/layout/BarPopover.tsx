'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

/**
 * One icon button at the right of the bar that opens a small panel — the
 * account pill's pattern (a plain disclosure) without the account details.
 *
 * Escape or a click outside closes it and returns focus to the button, so the
 * bar's shortcuts behave the same for every panel: notifications, messages, and
 * anything else that lands here later.
 *
 * The panel body is static; only `footer` may be a function, because a footer
 * usually holds a link and the panel has to close itself when that link is
 * followed (a soft navigation would otherwise leave it open over the new page).
 */
export default function BarPopover({
  label,
  icon: Icon,
  title,
  children,
  footer,
  badge,
}: {
  /** The button's name, and the panel's accessible name. */
  label: string;
  icon: LucideIcon;
  /** The heading inside the panel. */
  title: string;
  /** A function when the body holds links that should close the panel (a list of chats). */
  children: ReactNode | ((close: () => void) => ReactNode);
  footer?: ReactNode | ((close: () => void) => ReactNode);
  /** Optional count shown on the button, for example the unread badge. */
  badge?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (!wrap.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const close = () => setOpen(false);

  return (
    <div ref={wrap} className="relative flex items-center">
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((value) => !value)}
        className={`relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border bg-white/10 text-[#dad7ff] transition-colors hover:bg-white/20 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:h-10 sm:w-10 touch:h-11 touch:w-11 ${
          open ? 'border-white/60 bg-white/20 text-white' : 'border-white/25'
        }`}
      >
        <Icon className="h-[20px] w-[20px]" strokeWidth={2} aria-hidden="true" />
        {badge ? (
          // A soft red dot on the button's corner. The ring is the header's own
          // colour, so the badge reads as cut out of the bar (the pattern LinkedIn
          // and Facebook use). One digit is a circle; more stretch it into a pill.
          // It pops in gently when the number changes (key = the number). Explicit
          // pixel sizes, because Tailwind has no h-4.5.
          <span
            key={typeof badge === "string" || typeof badge === "number" ? badge : undefined}
            className="badge-pop pointer-events-none absolute -right-1.5 -top-1.5 flex h-[19px] min-w-[19px] items-center justify-center rounded-full bg-gradient-to-b from-[#ff5d62] to-[#e5383b] px-[6px] text-[11px] font-bold leading-none tabular-nums text-white shadow-[0_2px_6px_rgba(229,56,59,0.45)] ring-2 ring-[#1E1B4B]"
          >
            {badge}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          id={panelId}
          role="dialog"
          aria-label={label}
          // On a phone the bell sits in the middle of the bar, so a panel hung from it would run off the left edge: there it spans the screen under the bar. From sm up it hangs under the button.
          className="fixed inset-x-3 top-[68px] z-50 max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-3 sm:max-h-[calc(100dvh-7rem)] sm:w-80"
        >
          <div className="border-b border-slate-100 px-4 py-3">
            <p className="text-sm font-bold text-[#0F172A]">{title}</p>
          </div>

          {typeof children === 'function' ? children(close) : children}

          {footer ? (
            <div className="border-t border-slate-100 py-1">
              {typeof footer === 'function' ? footer(close) : footer}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
