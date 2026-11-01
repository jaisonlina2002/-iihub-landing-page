'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';

import Glyph from './Glyph';
import { ICON } from './icons';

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
}

const rowClass =
  'flex min-h-[44px] w-full cursor-pointer items-center gap-3 px-4 text-left text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none';

const quietLink =
  'text-[#dad7ff] transition-colors hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';

/**
 * The right-hand end of the header, as in the design: "My account" with its
 * chevron, "Sign out", and the person's round photo. "My account" and the photo
 * both open the same short menu (profile, account, settings, wallet), so
 * nothing about the account is loose in the bar. A plain disclosure: Tab moves
 * through the rows, Escape or a click outside closes it and returns focus to
 * the "My account" button.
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
  /** The word beside the chevron. */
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
      <span aria-hidden="true" className={`${size} flex shrink-0 items-center justify-center rounded-full bg-[#3525cd] text-white`}>
        <Glyph d={ICON.user} className="h-[18px] w-[18px]" />
      </span>
    );

  return (
    <div ref={wrap} className="relative flex items-center gap-2">
      <button
        ref={button}
        type="button"
        aria-label={`${accountLabel} menu`}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((value) => !value)}
        className={`flex cursor-pointer items-center gap-1 rounded-lg text-sm font-medium ${quietLink}`}
      >
        <span className="hidden md:inline">{accountLabel}</span>
        <Glyph d="M6 9l6 6 6-6" className={`h-[18px] w-[18px] transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      <button type="button" onClick={signOut} className={`hidden cursor-pointer rounded-lg px-1 text-xs font-semibold md:flex ${quietLink}`}>
        Sign out
      </button>

      {/* The photo opens the same menu with the mouse; the keyboard uses the button before it. */}
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        onClick={() => setOpen((value) => !value)}
        className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full ring-1 ring-white/25 transition hover:ring-2 hover:ring-white/50"
      >
        {photo('h-8 w-8')}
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
            {items.map((item) => {
              const body = (
                <>
                  <Glyph d={item.icon} className="h-4 w-4 shrink-0 text-slate-400" />
                  <span className="flex-1">{item.label}</span>
                  {item.hint ? <span className="text-xs font-semibold text-slate-500">{item.hint}</span> : null}
                </>
              );
              return item.href ? (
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
            })}
          </div>

          <div className="border-t border-slate-100 py-1 md:hidden">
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
