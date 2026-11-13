import type { CSSProperties, ReactNode } from 'react';

/**
 * The building blocks every loading placeholder in the app is made from, in the feed's colours.
 *
 * How they fit together:
 * - `SkeletonRegion` is the one container a screen reader notices: `role="status"`, `aria-busy`,
 *   and a single "Loading …" said in words. Everything inside it is `aria-hidden`.
 * - The shimmer (`animate-pulse`) sits on the region, only under `motion-safe:`, so a person who
 *   asked their system for reduced motion sees still shapes.
 * - `SkeletonLine`, `SkeletonAvatar`, `SkeletonCard` and `SkeletonListRow` are plain shapes, sized
 *   by the caller to match the real content so nothing jumps when it arrives.
 */

/** The darker fill: headings, avatars, buttons. */
export const BONE = 'bg-[#e5eeff]';
/** The lighter fill: body text, pictures. */
export const SOFT = 'bg-primary-soft';
/** The shimmer, only when the person has not asked for reduced motion. */
export const PULSE = 'motion-safe:animate-pulse';
/** The white card the real content sits in. */
export const CARD = 'rounded-2xl border border-line-strong bg-white shadow-card';

/** One bar of text. Pass the height and width the real line has (`h-4 w-2/5`). */
export function SkeletonLine({ className = 'h-3 w-full', soft = false, style }: { className?: string; soft?: boolean; style?: CSSProperties }) {
  return <div aria-hidden="true" data-skeleton="line" style={style} className={`rounded ${soft ? SOFT : BONE} ${className}`} />;
}

/** A round photo (or a rounded square logo with `square`). */
export function SkeletonAvatar({ size = 44, square = false, className = '' }: { size?: number; square?: boolean; className?: string }) {
  return (
    <div
      aria-hidden="true"
      data-skeleton="avatar"
      style={{ width: size, height: size }}
      className={`shrink-0 ${square ? 'rounded-xl' : 'rounded-full'} ${BONE} ${className}`}
    />
  );
}

/** A white card with placeholder content inside. */
export function SkeletonCard({ children, className = 'p-5', testId }: { children?: ReactNode; className?: string; testId?: string }) {
  return (
    <div aria-hidden="true" data-testid={testId} data-skeleton="card" className={`${CARD} ${className}`}>
      {children}
    </div>
  );
}

/** A pill-shaped button. */
export function SkeletonButton({ className = 'h-9 w-24' }: { className?: string }) {
  return <div aria-hidden="true" data-skeleton="button" className={`shrink-0 rounded-full ${BONE} ${className}`} />;
}

/** A row of a people / organisations list: photo, name, one line under it, and a button if the real row has one. */
export function SkeletonListRow({
  avatar = 44,
  square = false,
  action = false,
  lines = 1,
  className = 'px-5 py-3.5',
}: {
  avatar?: number;
  square?: boolean;
  action?: boolean;
  /** Lines of text under the name. */
  lines?: number;
  className?: string;
}) {
  return (
    <li aria-hidden="true" data-testid="skeleton-row" className={`flex items-center gap-3 ${className}`}>
      <SkeletonAvatar size={avatar} square={square} />
      <div className="min-w-0 flex-1 space-y-1.5">
        <SkeletonLine className="h-3.5 w-2/5" />
        {Array.from({ length: lines }, (_, i) => (
          <SkeletonLine key={i} soft className={`h-3 ${i === 0 ? 'w-3/5' : 'w-1/3'}`} />
        ))}
      </div>
      {action ? <SkeletonButton className="h-9 w-20" /> : null}
    </li>
  );
}

/** Several list rows with the same dividers as the real list. */
export function SkeletonList({
  rows = 4,
  listClassName = 'divide-y divide-slate-100',
  ...row
}: Parameters<typeof SkeletonListRow>[0] & { rows?: number; listClassName?: string }) {
  return (
    <ul aria-hidden="true" className={listClassName}>
      {Array.from({ length: rows }, (_, i) => (
        <SkeletonListRow key={i} {...row} />
      ))}
    </ul>
  );
}

/**
 * The one region a screen reader notices while something loads. `label` is said once ("Loading
 * notifications…"); the shapes inside are hidden from it and shimmer only when motion is allowed.
 */
export function SkeletonRegion({
  label = 'Loading…',
  children,
  className = '',
  testId,
}: {
  label?: string;
  children: ReactNode;
  className?: string;
  testId?: string;
}) {
  return (
    <div role="status" aria-busy="true" aria-live="polite" data-testid={testId} className={className}>
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className={PULSE}>
        {children}
      </div>
    </div>
  );
}

/** The tri-colour line and navy bar every signed-in screen has, before the real bar is drawn. */
export function ShellBarSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="flex h-[3px] w-full">
        <div className="flex-1 bg-[#FF9933]" />
        <div className="flex-1 bg-white" />
        <div className="flex-1 bg-[#128807]" />
      </div>
      <div className="flex h-[60px] items-center justify-between bg-gradient-to-r from-[#0F172A] to-[#1E1B4B] px-3 sm:h-[76px] sm:px-6">
        <div className="h-8 w-28 rounded bg-white/20 sm:h-10 sm:w-40" />
        <div className="hidden h-10 w-full max-w-md rounded-full bg-white/10 sm:block" />
        <div className="flex gap-2">
          <div className="h-9 w-9 rounded-full bg-white/15" />
          <div className="h-9 w-9 rounded-full bg-white/15" />
          <div className="h-9 w-24 rounded-full bg-white/15 max-sm:hidden" />
        </div>
      </div>
    </div>
  );
}

/**
 * A whole signed-in page while its route loads (`loading.tsx`): the bar, then `children` laid out
 * the way the page lays out its content.
 */
export function PageSkeleton({
  label,
  children,
  container = 'mx-auto w-full max-w-3xl px-4 py-6 sm:px-6',
  testId = 'page-skeleton',
}: {
  label: string;
  children: ReactNode;
  /** The page's own content wrapper (width and padding), so the shapes land where the content will. */
  container?: string;
  testId?: string;
}) {
  return (
    <SkeletonRegion label={label} testId={testId} className="min-h-screen bg-[#F1F4F9]">
      <ShellBarSkeleton />
      <div className={container}>{children}</div>
    </SkeletonRegion>
  );
}
