'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';

import Glyph from '../ui/Glyph';
import { ICON } from '../ui/icons';

/** One row of the account menu: a link, or an action (the profile panel, Sign out). */
export interface UserMenuItem {
  key: string;
  label: string;
  icon: string;
  href?: string;
  onSelect?: () => void;
  /** Small right-aligned note, such as "14 credits". */
  hint?: string;
  /** True for the page the person is on. */
  current?: boolean;
  /** Only on small screens, where the bar has no room for what it duplicates. */
  smallScreenOnly?: boolean;
  /** Starts a new group: a divider is drawn above this row. */
  groupStart?: boolean;
}

const rowClass =
  'flex min-h-[44px] w-full cursor-pointer items-center gap-3 px-4 text-left text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none';

/**
 * The right-hand end of the header: one rounded pill holding a menu icon and
 * the person's round photo (the way job sites such as Naukri show it). It opens
 * a short menu (profile, settings, wallet, Sign out), so nothing about the
 * account is loose in the bar. A plain disclosure: Tab moves through the rows,
 * Escape or a click outside closes it and returns focus to the pill.
 */
export default function UserMenu({
  items,
  signOut,
  avatarUrl,
  name,
  caption,
  accountLabel = 'My account',
}: {
  items: readonly UserMenuItem[];
  signOut: () => void;
  /** The profile photo; the person icon is shown when there is none. */
  avatarUrl?: string;
  name?: string;
  /** Second line under the name in the menu, such as the location. */
  caption?: string;
  /** The name the pill announces to screen readers, as "<label> menu". */
  accountLabel?: string;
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

  const choose = (action?: () => void) => () => {
    setOpen(false);
    action?.();
  };

  const photo = (size: string) =>
    avatarUrl ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={avatarUrl} alt="" className={`${size} shrink-0 rounded-full object-cover`} />
    ) : (
      <span aria-hidden="true" className={`${size} flex shrink-0 items-center justify-center rounded-full bg-primary text-white`}>
        <Glyph d={ICON.user} className="h-[18px] w-[18px]" />
      </span>
    );

  return (
    <div ref={wrap} className="relative flex items-center gap-2">
      <button
        ref={button}
        type="button"
        aria-label={`${accountLabel} menu`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((value) => !value)}
        className={`flex cursor-pointer items-center gap-2.5 rounded-full border bg-white/10 py-1 pl-1 pr-1 sm:pl-3.5 text-white transition-colors hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${open ? 'border-white/60 bg-white/20' : 'border-white/25'}`}
      >
        <Glyph d="M4 7h16M4 12h16M4 17h16" className="hidden h-[20px] w-[20px] text-[#dad7ff] sm:block" />
        {photo('h-9 w-9')}
      </button>

      {open ? (
        <div
          id={panelId}
          className="absolute right-0 top-full z-50 mt-3 w-72 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg"
        >
          {name ? (
            <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3">
              {photo('h-10 w-10')}
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-[#0F172A]">{name}</p>
                {caption ? <p className="truncate text-xs text-slate-500">{caption}</p> : null}
              </div>
            </div>
          ) : null}

          <div className="py-1">
            {items.map((item, index) => {
              const body = (
                <>
                  <Glyph d={item.icon} className="h-4 w-4 shrink-0 text-slate-400" />
                  <span className="flex-1">{item.label}</span>
                  {item.hint ? <span className="text-xs font-semibold text-slate-500">{item.hint}</span> : null}
                </>
              );
              const divider =
                item.groupStart && index > 0 ? (
                  <div key={`${item.key}-divider`} role="separator" className="my-1 border-t border-slate-100" />
                ) : null;
              const row = item.href ? (
                <Link
                  key={item.key}
                  href={item.href}
                  aria-current={item.current ? 'page' : undefined}
                  onClick={choose(item.onSelect)}
                  className={`${rowClass} ${item.current ? 'bg-slate-50 font-bold text-[#0F172A]' : ''} ${item.smallScreenOnly ? 'sm:hidden' : ''}`}
                >
                  {body}
                </Link>
              ) : (
                <button key={item.key} type="button" onClick={choose(item.onSelect)} className={rowClass}>
                  {body}
                </button>
              );
              return divider ? [divider, row] : row;
            })}
          </div>

          <div className="border-t border-slate-100 py-1">
            <button type="button" onClick={choose(signOut)} className={rowClass}>
              <Glyph d={ICON.logout} className="h-4 w-4 shrink-0 text-slate-400" />
              Sign out
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
