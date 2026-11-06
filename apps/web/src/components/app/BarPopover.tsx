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
  children: ReactNode;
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
        className={`relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border bg-white/10 text-[#dad7ff] transition-colors hover:bg-white/20 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:h-10 sm:w-10 ${
          open ? 'border-white/60 bg-white/20 text-white' : 'border-white/25'
        }`}
      >
        <Icon className="h-[20px] w-[20px]" strokeWidth={2} aria-hidden="true" />
        {badge ? (
          <span className="absolute -right-0.5 -top-0.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-[#ff4d6d] px-1 text-[10px] font-bold leading-none text-white shadow-sm">
            {badge}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          id={panelId}
          role="dialog"
          aria-label={label}
          className="absolute right-0 top-full z-50 mt-3 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg"
        >
          <div className="border-b border-slate-100 px-4 py-3">
            <p className="text-sm font-bold text-[#0F172A]">{title}</p>
          </div>

          {children}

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
