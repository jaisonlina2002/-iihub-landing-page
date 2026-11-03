import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/**
 * The building blocks of the Settings page, as in the prototype's /settings
 * screen: a white rounded card whose header has a tinted icon tile, a title and
 * one line of help, and tinted rows inside it (the prototype's
 * "surface-container-low" blue-grey).
 */

export function SettingsCard({
  id,
  Icon,
  tile,
  title,
  text,
  action,
  children,
}: {
  id?: string;
  Icon: LucideIcon;
  /** Tailwind classes for the icon tile, e.g. "bg-[#fff1e6] text-[#b45f06]". */
  tile: string;
  title: string;
  text: string;
  /** A badge or button on the right of the header. */
  action?: ReactNode;
  children: ReactNode;
}) {
  const headingId = id ? `${id}-title` : undefined;
  return (
    <section id={id} aria-labelledby={headingId} className="scroll-mt-28 rounded-3xl border border-[#dde5fa] bg-white p-5 shadow-card sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3.5">
          <span aria-hidden="true" className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${tile}`}>
            <Icon className="h-6 w-6" strokeWidth={1.8} />
          </span>
          <div className="min-w-0">
            <h2 id={headingId} className="font-heading text-xl font-bold leading-tight text-[#0b1c30]">{title}</h2>
            <p className="mt-0.5 text-sm text-[#565e74]">{text}</p>
          </div>
        </div>
        {action}
      </div>
      {children ? <div className="mt-6">{children}</div> : null}
    </section>
  );
}

/** A tinted row inside a card: icon, a title with help, and one action on the right. */
export function SettingsRow({
  Icon,
  title,
  text,
  badge,
  action,
  id,
}: {
  Icon: LucideIcon;
  title: string;
  text: ReactNode;
  badge?: ReactNode;
  action?: ReactNode;
  id?: string;
}) {
  return (
    <div id={id} className="flex scroll-mt-28 flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#eff4ff] px-4 py-3.5">
      <div className="flex min-w-0 items-center gap-3.5">
        <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-[#3525cd] shadow-sm">
          <Icon className="h-5 w-5" strokeWidth={1.8} />
        </span>
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-[15px] font-semibold text-[#0b1c30]">
            {title}
            {badge}
          </p>
          <div className="text-[13px] text-[#565e74]">{text}</div>
        </div>
      </div>
      {action}
    </div>
  );
}

/** The small "Soon" tag for what is planned but not built. */
export function SoonBadge() {
  return <span className="inline-flex items-center rounded-full bg-[#dae2fd] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[#5c647a]">Soon</span>;
}

/** The white pill button the prototype uses on its tinted rows. */
export const rowButton =
  "inline-flex min-h-[40px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-white px-4 text-sm font-bold text-[#3525cd] shadow-sm ring-1 ring-[#dde5fa] transition-colors hover:bg-[#f6f8ff] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd] disabled:cursor-not-allowed disabled:opacity-60";
