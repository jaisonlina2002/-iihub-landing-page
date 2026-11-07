"use client";

import Link from "next/link";

import Glyph from "./Glyph";

/**
 * A button or link drawn as an icon alone. The words live in the accessible
 * name (`aria-label`) and in a small tooltip on hover and keyboard focus, so a
 * screen reader and a mouse both still get the word while the screen stays
 * quiet.
 */

type Tone = "neutral" | "primary" | "warn" | "danger" | "success";

const TONES: Record<Tone, string> = {
  neutral: "border-slate-300 bg-white text-slate-700 hover:bg-slate-50",
  primary: "border-indigo-600 bg-indigo-600 text-white shadow-md shadow-indigo-600/20 hover:bg-indigo-700",
  warn: "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100",
  danger: "border-rose-200 bg-white text-rose-600 hover:bg-rose-50",
  success: "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100",
};

const SIZES = { sm: "h-8 w-8", md: "h-10 w-10" } as const;

interface Base {
  icon: string;
  /** The word for this action: the accessible name and the tooltip. */
  label: string;
  tone?: Tone;
  size?: keyof typeof SIZES;
  className?: string;
}

type Props = Base &
  (
    | { href: string; onClick?: never; type?: never; disabled?: never }
    | { href?: never; onClick?: () => void; type?: "button" | "submit"; disabled?: boolean }
  );

export default function IconButton(props: Props) {
  const { icon, label, tone = "neutral", size = "sm", className = "" } = props;
  const classes = `group relative inline-flex shrink-0 cursor-pointer items-center justify-center rounded-xl border transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${SIZES[size]} ${TONES[tone]} ${className}`;
  const inner = (
    <>
      <Glyph d={icon} className={size === "md" ? "h-5 w-5" : "h-4 w-4"} />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-8 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap max-sm:hidden rounded-md bg-slate-900 px-2 py-1 text-[10px] font-semibold text-white opacity-0 shadow transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
      >
        {label}
      </span>
    </>
  );

  if (props.href !== undefined) {
    return (
      <Link href={props.href} aria-label={label} className={classes}>
        {inner}
      </Link>
    );
  }
  return (
    <button type={props.type ?? "button"} onClick={props.onClick} disabled={props.disabled} aria-label={label} className={classes}>
      {inner}
    </button>
  );
}
