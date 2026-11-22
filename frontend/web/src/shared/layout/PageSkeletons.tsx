import type { ReactNode } from 'react';

import {
  BONE,
  CARD,
  PageSkeleton,
  SkeletonAvatar,
  SkeletonButton,
  SkeletonCard,
  SkeletonLine,
  SkeletonList,
  SkeletonRegion,
  SOFT,
} from '@/shared/ui/Skeleton';

import { PostCardSkeleton } from '../../features/feed/components/FeedSkeleton';

/**
 * The loading placeholder of each page, drawn in the page's own layout so nothing jumps when the
 * content arrives. Every page has its shapes once (`xxxShapes`, plain and hidden from screen
 * readers), used in two places:
 * - `XxxSkeleton`: the content area inside the real AppShell while the data loads (first load,
 *   a retry, a refresh), wrapped in one busy region.
 * - `XxxRouteSkeleton`: the same shapes under the bar, for the route's `loading.tsx` (shown while
 *   Next fetches the page itself).
 */

/* ------------------------------------------------------------------ building pieces */

/** A card with a heading and some lines of text. */
function TextCard({ lines = 3, heading = 'w-1/4' }: { lines?: number; heading?: string }) {
  return (
    <SkeletonCard className="space-y-3 p-5">
      <SkeletonLine className={`h-5 ${heading}`} />
      {Array.from({ length: lines }, (_, i) => (
        <SkeletonLine key={i} soft className={`h-3.5 ${i === lines - 1 ? 'w-3/4' : 'w-full'}`} />
      ))}
    </SkeletonCard>
  );
}

/** A card holding a list: heading, tab strip, rows. The network and notifications pages are this. */
function ListCard({ rows, tabs = 0, action = false, children }: { rows: number; tabs?: number; action?: boolean; children?: ReactNode }) {
  return (
    <SkeletonCard className="overflow-hidden">
      <div className="space-y-2 border-b border-slate-100 px-5 py-4">
        <SkeletonLine className="h-6 w-40" />
        <SkeletonLine soft className="h-3.5 w-64 max-w-full" />
      </div>
      {tabs > 0 ? (
        <div className="flex h-[45px] items-center gap-4 overflow-hidden border-b border-slate-100 px-5">
          {Array.from({ length: tabs }, (_, i) => (
            <SkeletonLine key={i} className="h-3.5 w-20 shrink-0" />
          ))}
        </div>
      ) : null}
      {children ?? <SkeletonList rows={rows} action={action} />}
    </SkeletonCard>
  );
}

/* ------------------------------------------------------------------ profile (/profile/[username]) */

function profileShapes() {
  return (
    <div className="space-y-4">
      <SkeletonCard className="overflow-visible">
        <div className="relative">
          <div className={`h-28 rounded-t-2xl sm:h-40 ${SOFT}`} />
          <div className="absolute -bottom-12 left-5 h-24 w-24 rounded-full border-4 border-white bg-white sm:-bottom-14 sm:h-28 sm:w-28">
            <div className={`h-full w-full rounded-full ${BONE}`} />
          </div>
        </div>
        <div className="px-5 pb-5 pt-14 sm:pt-16">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-[12rem] flex-1 space-y-2">
              <SkeletonLine className="h-7 w-1/2 sm:h-8" />
              <SkeletonLine soft className="h-4 w-1/4" />
              <SkeletonLine soft className="h-4 w-1/3" />
            </div>
            <div className="flex gap-2">
              <SkeletonButton className="h-9 w-24" />
              <SkeletonButton className="h-9 w-20" />
            </div>
          </div>
          <div className="mt-3 flex gap-2">
            <SkeletonButton className="h-6 w-20" />
            <SkeletonButton className="h-6 w-24" />
          </div>
        </div>
      </SkeletonCard>
      <TextCard />
      <TextCard lines={2} />
    </div>
  );
}

export function ProfileSkeleton() {
  return (
    <SkeletonRegion label="Loading profile…" testId="profile-skeleton">
      {profileShapes()}
    </SkeletonRegion>
  );
}

export function ProfileRouteSkeleton() {
  return (
    <PageSkeleton label="Loading profile…" container="mx-auto w-full max-w-3xl px-3 py-4 sm:px-6 sm:py-6">
      {profileShapes()}
    </PageSkeleton>
  );
}

/* ------------------------------------------------------------------ lists (network, notifications, search, org posts) */

/** Rows while a list loads, inside a card that is already on screen. */
export function ListSkeleton({
  label,
  rows = 4,
  avatar = 44,
  square = false,
  action = false,
  lines = 1,
  rowClassName = 'px-5 py-3.5',
  listClassName = 'divide-y divide-slate-100',
  testId = 'list-skeleton',
}: {
  label: string;
  rows?: number;
  avatar?: number;
  square?: boolean;
  action?: boolean;
  lines?: number;
  rowClassName?: string;
  listClassName?: string;
  testId?: string;
}) {
  return (
    <SkeletonRegion label={label} testId={testId}>
      <SkeletonList rows={rows} avatar={avatar} square={square} action={action} lines={lines} className={rowClassName} listClassName={listClassName} />
    </SkeletonRegion>
  );
}

export function NetworkRouteSkeleton() {
  return (
    <PageSkeleton label="Loading your network…">
      <ListCard rows={5} tabs={5} action />
    </PageSkeleton>
  );
}

export function NotificationsRouteSkeleton() {
  return (
    <PageSkeleton label="Loading notifications…">
      <ListCard rows={5} tabs={2} />
    </PageSkeleton>
  );
}

/* ------------------------------------------------------------------ wallet */

function walletShapes() {
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-3">
          <SkeletonAvatar size={44} square />
          <div className="flex-1 space-y-2">
            <SkeletonLine soft className="h-3 w-28" />
            <SkeletonLine className="h-8 w-36" />
          </div>
        </div>
        <SkeletonLine soft className="mt-3 h-3.5 w-4/5" />
      </div>
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <SkeletonLine className="mb-3 h-5 w-20" />
        <ul>
          {[0, 1, 2, 3, 4].map((i) => (
            <li key={i} className="flex items-center justify-between gap-3 border-b border-slate-100 px-1 py-3 last:border-b-0">
              <div className="flex-1 space-y-1.5">
                <SkeletonLine className="h-3.5 w-1/2" />
                <SkeletonLine soft className="h-3 w-1/4" />
              </div>
              <SkeletonLine className="h-4 w-12" />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function WalletSkeleton() {
  return (
    <SkeletonRegion label="Loading your wallet…" testId="wallet-skeleton">
      {walletShapes()}
    </SkeletonRegion>
  );
}

export function WalletRouteSkeleton() {
  return (
    <PageSkeleton label="Loading your wallet…" container="mx-auto max-w-2xl px-4 py-8">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="space-y-2">
          <SkeletonLine className="h-8 w-28" />
          <SkeletonLine soft className="h-3.5 w-56" />
        </div>
        <SkeletonAvatar size={40} />
      </div>
      {walletShapes()}
    </PageSkeleton>
  );
}

/* ------------------------------------------------------------------ search */

export function SearchResultsSkeleton({ kind }: { kind: 'people' | 'posts' | 'orgs' }) {
  return (
    <SkeletonRegion label="Searching…" testId="search-skeleton">
      {kind === 'posts' ? (
        <ul className={`${CARD} divide-y divide-[#e3e9f8]`}>
          {[0, 1, 2, 3].map((i) => (
            <li key={i} className="space-y-2 px-4 py-3.5 sm:px-5">
              <div className="flex gap-2">
                <SkeletonButton className="h-5 w-16" />
                <SkeletonLine soft className="h-4 w-28" />
              </div>
              <SkeletonLine className="h-4 w-3/5" />
              <SkeletonLine soft className="h-3.5 w-full" />
            </li>
          ))}
        </ul>
      ) : (
        <SkeletonList
          rows={5}
          avatar={kind === 'people' ? 48 : 44}
          square={kind === 'orgs'}
          action={kind === 'people'}
          className="px-4 py-3.5 sm:px-5"
          listClassName={`${CARD} divide-y divide-[#e3e9f8]`}
        />
      )}
    </SkeletonRegion>
  );
}

function searchShapes() {
  return (
    <>
      <SkeletonLine className="h-11 w-full rounded-xl" />
      <div className="mt-4 flex gap-4 border-b border-line-strong pb-3">
        {[0, 1, 2].map((i) => (
          <SkeletonLine key={i} className="h-4 w-20" />
        ))}
      </div>
      <div className="mt-4">
        <SkeletonList rows={5} avatar={48} action className="px-4 py-3.5 sm:px-5" listClassName={`${CARD} divide-y divide-[#e3e9f8]`} />
      </div>
    </>
  );
}

/** The whole search screen before its query is read (the Suspense fallback and `loading.tsx`). */
export function SearchRouteSkeleton() {
  return (
    <PageSkeleton label="Loading search…" container="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6">
      {searchShapes()}
    </PageSkeleton>
  );
}

/* ------------------------------------------------------------------ one post (/post/[id]) */

export function PostSkeleton() {
  return (
    <SkeletonRegion label="Loading the post…" testId="post-loading">
      <PostCardSkeleton />
      <SkeletonCard className="mt-5 space-y-3 p-5">
        <SkeletonLine className="h-5 w-1/4" />
        <SkeletonLine soft className="h-10 w-full rounded-xl" />
      </SkeletonCard>
    </SkeletonRegion>
  );
}

export function PostRouteSkeleton() {
  return (
    <PageSkeleton label="Loading the post…" container="mx-auto max-w-[780px] space-y-5 px-4 py-6">
      <SkeletonLine className="h-5 w-28" />
      <PostCardSkeleton />
    </PageSkeleton>
  );
}

/* ------------------------------------------------------------------ settings */

function settingsShapes() {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[18.5rem_minmax(0,1fr)]">
      <div className="min-w-0 space-y-4">
        <div className="rounded-3xl border border-line bg-white p-2 shadow-card lg:p-5">
          <SkeletonLine className="hidden h-6 w-40 lg:block" />
          <div className="flex gap-1.5 overflow-hidden lg:mt-4 lg:block lg:space-y-2">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <SkeletonLine key={i} soft className="h-10 w-32 shrink-0 rounded-xl lg:w-full" />
            ))}
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-3xl border border-line bg-white p-4 shadow-card">
          <SkeletonAvatar size={44} />
          <div className="flex-1 space-y-1.5">
            <SkeletonLine soft className="h-3 w-24" />
            <SkeletonLine className="h-4 w-20" />
          </div>
        </div>
      </div>
      <div className="min-w-0 space-y-6">
        <div className="overflow-hidden rounded-3xl border border-line bg-white shadow-card">
          <div className={`aspect-[4/1] w-full ${SOFT}`} />
          <div className="flex items-center gap-4 px-5 py-5 sm:px-7">
            <SkeletonAvatar size={64} />
            <div className="flex-1 space-y-2">
              <SkeletonLine className="h-6 w-1/3" />
              <SkeletonLine soft className="h-3.5 w-1/2" />
            </div>
          </div>
        </div>
        <TextCard lines={4} />
        <TextCard lines={3} />
      </div>
    </div>
  );
}

export function SettingsSkeleton() {
  return (
    <SkeletonRegion label="Loading your settings…" testId="settings-skeleton">
      {settingsShapes()}
    </SkeletonRegion>
  );
}

export function SettingsRouteSkeleton() {
  return (
    <PageSkeleton label="Loading your settings…" container="mx-auto max-w-[1240px] px-4 py-6 sm:px-6">
      <SkeletonLine className="mb-5 h-5 w-48" />
      {settingsShapes()}
    </PageSkeleton>
  );
}

/** Rows inside a settings card (sessions, notification switches, alerts), in the card's own tile shape. */
export function SettingsRowsSkeleton({ label, rows = 3, className = 'space-y-2.5' }: { label: string; rows?: number; className?: string }) {
  return (
    <SkeletonRegion label={label} testId="settings-rows-skeleton" className="mt-4">
      <div className={className}>
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center gap-3.5 rounded-2xl bg-primary-soft px-4 py-3.5">
            <div className="h-11 w-11 shrink-0 rounded-full bg-white" />
            <div className="flex-1 space-y-1.5">
              <div className="h-3.5 w-2/5 rounded bg-white" />
              <div className="h-3 w-3/5 rounded bg-white/70" />
            </div>
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}

/* ------------------------------------------------------------------ create a post */

/** The post-type boxes of step 1. */
export function PostTypesSkeleton() {
  return (
    <SkeletonRegion label="Loading post types…" testId="post-types-skeleton">
      <div className="space-y-3">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-card sm:flex-row sm:items-stretch">
            <div className={`flex h-[56px] shrink-0 items-center gap-3 rounded-xl px-4 sm:w-52 ${SOFT}`}>
              <div className={`h-7 w-7 rounded ${BONE}`} />
              <SkeletonLine className="h-4 w-24" />
            </div>
            <div className="flex flex-1 flex-wrap content-center gap-2">
              {[96, 120, 88].map((w, j) => (
                <div key={j} style={{ width: w }} className={`h-9 rounded-lg ${BONE}`} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}

/** Step 2's fields while a draft is read. */
export function PostFormSkeleton() {
  return (
    <SkeletonRegion label="Loading the form…" testId="post-form-skeleton">
      <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-card">
        {[0, 1, 2].map((i) => (
          <div key={i} className="space-y-1.5">
            <SkeletonLine className="h-2.5 w-20" />
            <SkeletonLine soft className="h-11 w-full rounded-xl" />
          </div>
        ))}
        <SkeletonLine soft className="h-28 w-full rounded-xl" />
      </div>
    </SkeletonRegion>
  );
}

export function CreateRouteSkeleton() {
  return (
    <PageSkeleton label="Loading the composer…" container="flex justify-center sm:p-4">
      <div className="w-full max-w-2xl bg-white sm:rounded-2xl sm:border sm:border-slate-200 sm:shadow-2xl">
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 sm:px-6 sm:pt-6">
          <SkeletonLine className="h-5 w-32" />
          <SkeletonButton className="h-7 w-28" />
        </div>
        <div className="space-y-3 px-4 py-4 sm:px-6">
          <SkeletonLine soft className="h-3 w-3/4" />
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3 sm:flex-row">
              <div className={`h-[56px] rounded-xl sm:w-52 ${SOFT}`} />
              <div className="flex flex-1 flex-wrap content-center gap-2">
                {[96, 120, 88].map((w, j) => (
                  <div key={j} style={{ width: w }} className={`h-9 rounded-lg ${BONE}`} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </PageSkeleton>
  );
}

/* ------------------------------------------------------------------ organisation workspace (dashboard, profile, settings, verification, posts) */

const ORG_CARD = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]';

function orgContentShapes() {
  return (
    <div className="space-y-6">
      <div className={`${ORG_CARD} flex flex-wrap items-center gap-4 p-5 sm:p-6`}>
        <SkeletonAvatar size={56} square />
        <div className="min-w-0 flex-1 space-y-2">
          <SkeletonLine soft className="h-3 w-32" />
          <SkeletonLine className="h-7 w-1/2" />
          <SkeletonLine soft className="h-4 w-2/5" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={`${ORG_CARD} h-[104px] p-5`}>
            <SkeletonLine soft className="h-3 w-2/3" />
            <SkeletonLine className="mt-3 h-7 w-1/3" />
          </div>
        ))}
      </div>
      <div className={`${ORG_CARD} space-y-3 p-5 sm:p-6`}>
        <SkeletonLine className="h-5 w-40" />
        {[0, 1, 2].map((i) => (
          <SkeletonLine key={i} soft className="h-4 w-full" />
        ))}
      </div>
    </div>
  );
}

/** The content area of an organisation workspace page, inside the real workspace. */
export function OrgWorkspaceSkeleton({ label = 'Loading…' }: { label?: string }) {
  return (
    <SkeletonRegion label={label} testId="org-workspace-skeleton">
      {orgContentShapes()}
    </SkeletonRegion>
  );
}

export function OrgWorkspaceRouteSkeleton({ label = 'Loading…' }: { label?: string }) {
  return (
    <PageSkeleton label={label} container="mx-auto flex max-w-7xl gap-6 px-4 py-6 sm:px-6">
      <div className={`${ORG_CARD} hidden w-64 shrink-0 space-y-3 self-start p-3 lg:block`}>
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <SkeletonLine key={i} soft className="h-9 w-full rounded-lg" />
        ))}
      </div>
      <div className="min-w-0 flex-1 space-y-6">
        <SkeletonLine className="h-11 w-44 rounded-xl lg:hidden" />
        {orgContentShapes()}
      </div>
    </PageSkeleton>
  );
}

/** Rows of an organisation's post list (published or drafts). */
export function OrgPostRowsSkeleton() {
  return (
    <SkeletonRegion label="Loading posts…" testId="org-posts-skeleton">
      <ul className="divide-y divide-slate-100">
        {[0, 1, 2, 3, 4].map((i) => (
          <li key={i} className="flex items-center justify-between gap-3 py-3">
            <div className="flex-1 space-y-1.5">
              <SkeletonLine className="h-4 w-1/2" />
              <SkeletonLine soft className="h-3 w-1/3" />
            </div>
            <SkeletonLine className="h-5 w-16" />
          </li>
        ))}
      </ul>
    </SkeletonRegion>
  );
}

/* ------------------------------------------------------------------ a public organisation page (/company, /institution, /org/landing) */

function orgPageShapes() {
  return (
    <>
      <div className="h-14 border-b border-slate-200/80 bg-white">
        <div className="mx-auto flex h-14 max-w-6xl items-center px-4 sm:px-6">
          <SkeletonLine className="h-8 w-28" />
        </div>
      </div>
      <div className="mx-auto max-w-6xl px-4 pb-16 pt-5 sm:px-6">
        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
          <div className={`h-36 sm:h-48 ${SOFT}`} />
          <div className="px-5 pb-6 sm:px-8">
            <div className={`-mt-12 h-24 w-24 rounded-2xl border-4 border-white sm:-mt-14 sm:h-28 sm:w-28 ${BONE}`} />
            <SkeletonLine className="mt-4 h-8 w-1/2" />
            <SkeletonLine soft className="mt-2 h-4 w-1/3" />
            <div className="mt-4 flex gap-2">
              <SkeletonButton className="h-7 w-24" />
              <SkeletonButton className="h-7 w-20" />
            </div>
          </div>
        </div>
        <div className="mt-5 grid gap-5 lg:grid-cols-3">
          <div className="space-y-5 lg:col-span-2">
            <TextCard lines={4} />
            <TextCard lines={3} />
          </div>
          <TextCard lines={4} heading="w-1/2" />
        </div>
      </div>
    </>
  );
}

export function OrgPageSkeleton() {
  return (
    <SkeletonRegion label="Loading the page…" testId="org-page-skeleton" className="min-h-screen w-full bg-slate-100">
      {orgPageShapes()}
    </SkeletonRegion>
  );
}

/* ------------------------------------------------------------------ the profile set-up screens */

/** The set-up wizard (person or organisation) before its saved answers are read: preview card and the step card. */
export function SetupSkeleton({ label = 'Loading your profile…', withBar = false }: { label?: string; withBar?: boolean }) {
  return (
    <SkeletonRegion label={label} testId="setup-skeleton" className="relative mt-0 min-w-0 flex-1 sm:mt-4">
      {withBar ? (
        <div className="mb-4 flex items-center justify-between gap-4 max-sm:px-4 max-sm:py-3 sm:-mt-4">
          <SkeletonAvatar size={40} square />
          <SkeletonButton className="h-9 w-48" />
        </div>
      ) : null}
      <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[360px_minmax(0,1fr)]">
        <div className="hidden rounded-3xl bg-white/80 p-6 shadow-sm ring-1 ring-slate-900/5 lg:block">
          <SkeletonAvatar size={80} />
          <SkeletonLine className="mt-4 h-5 w-3/5" />
          <SkeletonLine soft className="mt-2 h-3.5 w-2/5" />
          <div className="mt-6 space-y-3">
            {[0, 1, 2, 3].map((i) => (
              <SkeletonLine key={i} soft className="h-3.5 w-full" />
            ))}
          </div>
        </div>
        <div className="w-full rounded-3xl bg-white px-4 py-5 shadow-sm ring-1 ring-slate-900/5 sm:px-8 sm:py-7">
          <SkeletonLine className="h-7 w-1/2" />
          <SkeletonLine soft className="mt-2 h-3.5 w-3/4" />
          <div className="mt-6 space-y-5">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="space-y-1.5">
                <SkeletonLine className="h-3 w-24" />
                <SkeletonLine soft className="h-12 w-full rounded-xl" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </SkeletonRegion>
  );
}

/* ------------------------------------------------------------------ sign-in style screens */

/**
 * The sign-in style screens (sign in, sign up, code, password reset, Google confirm) before they
 * have read their query string: the blue hero on the left from lg up, and the form column.
 * `variant="card"` is the small centred card of the unsubscribe screen.
 */
export function AuthScreenSkeleton({ label = 'Loading…', variant = 'split' }: { label?: string; variant?: 'split' | 'card' }) {
  const form = (
    <>
      <SkeletonLine className="h-9 w-3/4" />
      <SkeletonLine soft className="mt-3 h-4 w-full" />
      {[0, 1].map((i) => (
        <div key={i} className="mt-6 space-y-1.5">
          <SkeletonLine className="h-3 w-24" />
          <SkeletonLine soft className="h-12 w-full rounded-xl" />
        </div>
      ))}
      <SkeletonLine className="mt-8 h-12 w-full rounded-xl" />
    </>
  );
  if (variant === 'card') {
    return (
      <SkeletonRegion label={label} testId="auth-skeleton" className="mx-auto flex min-h-screen max-w-md items-center px-4">
        <div className="w-full rounded-2xl border border-line-strong bg-white p-6">
          <SkeletonLine className="mx-auto h-6 w-3/5" />
          <SkeletonLine soft className="mx-auto mt-3 h-3.5 w-4/5" />
          <SkeletonLine className="mx-auto mt-5 h-10 w-40 rounded-full" />
        </div>
      </SkeletonRegion>
    );
  }
  return (
    <SkeletonRegion label={label} testId="auth-skeleton" className="min-h-screen w-full bg-white">
      <div className="lg:grid lg:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)]">
        <div className="hidden h-screen bg-[linear-gradient(135deg,#eaf2ff_0%,#dbe8ff_45%,#c9dcfb_100%)] px-12 py-10 lg:block xl:px-16">
          <div className="h-10 w-40 rounded bg-white/60" />
          <div className="mt-10 h-24 max-w-lg rounded-xl bg-white/50" />
        </div>
        <div className="flex min-h-screen items-center justify-center px-5 py-6 sm:px-10">
          <div className="w-full max-w-md">{form}</div>
        </div>
      </div>
    </SkeletonRegion>
  );
}

/** The set-up wizard as a whole route (`loading.tsx`): its light background, the bar and the two cards. */
export function SetupRouteSkeleton({ label = 'Loading your profile…' }: { label?: string }) {
  return (
    <div className="flex min-h-dvh w-full flex-col bg-gradient-to-br from-white via-[#f3f7ff] to-[#e8f0ff] sm:px-8 sm:py-5">
      <SetupSkeleton label={label} withBar />
    </div>
  );
}
