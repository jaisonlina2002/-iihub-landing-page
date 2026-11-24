'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Building2, CircleCheck, CirclePlus, Settings } from 'lucide-react';
import { getOrgProfile, type OrgProfileView } from '@/features/organization/api/orgProfile';
import { SkeletonLine } from '@/shared/ui/Skeleton';

/**
 * What an organisation or institute sees on the feed instead of a person's
 * profile card and "Strengthen Profile" box: its own page (logo, cover, name,
 * verification), how complete the page is, and links to manage it.
 */

/** The page of the signed-in organisation, for the feed and the account menu. Null until read, or when it cannot be. */
export function useOrgSummary(enabled: boolean): OrgProfileView | null {
  const [org, setOrg] = useState<OrgProfileView | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    getOrgProfile()
      .then((view) => !cancelled && setOrg(view))
      .catch(() => {
        // The feed still works without the card.
      });
    return () => {
      cancelled = true;
    };
  }, [enabled]);
  return org;
}

const HEADING = 'font-heading';

const FIELD_LABELS: Record<string, string> = {
  about: 'About',
  city: 'City',
  website: 'Website',
  industry: 'Industry',
  sizeBand: 'Company size',
  state: 'State',
};

/** Which profile-setup step each missing field is filled in on. */
const FIELD_STEP: Record<string, number> = { about: 1, city: 2, industry: 2, sizeBand: 2, state: 2, website: 3 };

function initials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => word.charAt(0).toUpperCase())
      .join('') || '·'
  );
}

export function OrgProfileCard({ org }: { org: OrgProfileView | null }) {
  const place = org?.profile.city ?? org?.profile.state ?? '';
  const kindLabel = org?.kind === 'institution' ? 'Institute' : 'Organisation';
  // Still reading the page: show the shape of the card, not the placeholder
  // name "Your organisation", which would read as "you have no page yet".
  const loading = org === null;
  return (
    <section aria-label="Your organisation" className="rounded-2xl border border-line-strong bg-white shadow-card">
      <div className="relative aspect-[4/1] w-full">
        <div aria-hidden="true" className="absolute inset-0 overflow-hidden rounded-t-2xl bg-gradient-to-r from-[#1E1B4B] to-primary">
          {org?.coverUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img loading="lazy" decoding="async" src={org.coverUrl} alt="" className="h-full w-full object-cover" />
          ) : null}
        </div>
        {org?.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img loading="lazy" decoding="async" src={org.logoUrl} alt={`${org.name} logo`} className="absolute -bottom-7 left-5 h-14 w-14 rounded-2xl bg-white object-cover shadow-md ring-[3px] ring-white" />
        ) : loading ? (
          <span aria-hidden="true" className="absolute -bottom-7 left-5 h-14 w-14 rounded-2xl bg-[#e5eeff] shadow-md ring-[3px] ring-white" />
        ) : (
          <span
            aria-hidden="true"
            className={`${HEADING} absolute -bottom-7 left-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FF9933] text-xl font-bold uppercase text-[#0F172A] shadow-md ring-[3px] ring-white`}
          >
            {initials(org?.name ?? '')}
          </span>
        )}
      </div>
      <div className="flex flex-col px-5 pb-5 pt-10">
        <div className="flex items-center gap-1.5">
          {loading ? (
            <SkeletonLine className="h-6 w-44" />
          ) : (
            <span className={`${HEADING} min-w-0 truncate text-xl font-semibold leading-7 text-ink`}>{org?.name ?? 'Your organisation'}</span>
          )}
          {org?.verified ? (
            <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-[#128807]" fill="currentColor" role="img" aria-label="Verified">
              <title>Domain verified</title>
              <path d="M23 12l-2.44-2.79.34-3.69-3.61-.82-1.89-3.2L12 2.96 8.6 1.5 6.71 4.69 3.1 5.5l.34 3.7L1 12l2.44 2.79-.34 3.7 3.61.82L8.6 22.5l3.4-1.47 3.4 1.46 1.89-3.19 3.61-.82-.34-3.69L23 12zm-12.91 4.72-3.8-3.81 1.48-1.48 2.32 2.33 5.85-5.87 1.48 1.48-7.33 7.35z" />
            </svg>
          ) : null}
        </div>
        {loading ? (
          <SkeletonLine className="mt-1.5 h-3.5 w-48" soft />
        ) : (
          <span className="mt-1 flex items-center gap-1 text-[13px] text-muted">
            <Building2 className="h-4 w-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />
            <span className="truncate">{[kindLabel, place].filter(Boolean).join(' • ')}</span>
          </span>
        )}
        {org?.profile.tagline ? <p className="mt-2 text-[13px] text-[#464555]">{org.profile.tagline}</p> : null}

        <div className="mt-4 flex items-center justify-between border-t border-[#e8edfb] pt-3 text-xs">
          <Link
            href={org?.slug ? `/${org.kind === 'organization' ? 'company' : 'institution'}/${org.slug}` : '/org/landing'}
            className="font-semibold text-primary transition-colors hover:text-[#4338CA]"
          >
            View my page
          </Link>
          <Link href="/org/settings/account" className="flex items-center gap-1 text-[#464555] transition-colors hover:text-ink">
            <Settings className="h-[15px] w-[15px]" strokeWidth={1.9} aria-hidden="true" />
            Settings
          </Link>
        </div>
      </div>
    </section>
  );
}

export function OrgStrengthCard({ org }: { org: OrgProfileView | null }) {
  const percent = org?.completeness.percent ?? 0;
  const missing = org?.completeness.missing ?? [];
  // The page summary is still being read: draw the shape of the card (a
  // percentage, a bar, a line of text) rather than a bare "…", which reads
  // as "you have nothing here" instead of "this is still arriving".
  const loading = org === null;
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line-strong bg-white p-5 shadow-card">
      <div className="flex items-center justify-between">
        <span className={`${HEADING} text-[15px] font-bold text-ink`}>Strengthen your page</span>
        {loading ? (
          <SkeletonLine className="h-3 w-20" />
        ) : (
          <span className="text-xs font-bold tracking-[0.025em] text-[#128807]">{percent}% Complete</span>
        )}
      </div>
      <div
        className="h-2 w-full overflow-hidden rounded-full bg-[#e5eeff]"
        role="progressbar"
        aria-label="Page completeness"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className="h-full rounded-full bg-[#128807] transition-all duration-700" style={{ width: `${percent}%` }} />
      </div>
      <div className="mt-1 flex flex-col gap-2">
        {loading ? (
          <>
            <SkeletonLine className="h-3.5 w-3/5" soft />
            <SkeletonLine className="h-3.5 w-2/5" soft />
          </>
        ) : org && missing.length > 0 ? (
          missing.slice(0, 3).map((field) => (
            <div key={field} className="flex items-center justify-between gap-2 text-[13px] text-[#464555]">
              <span className="flex min-w-0 items-center gap-1.5">
                <CirclePlus className="h-[18px] w-[18px] shrink-0 text-muted" strokeWidth={1.9} aria-hidden="true" />
                <span className="truncate">Add your {(FIELD_LABELS[field] ?? field).toLowerCase()}</span>
              </span>
              <Link href={`/org/profile-setup?step=${FIELD_STEP[field] ?? 1}`} className="text-xs font-bold text-indigo-600 hover:underline">
                Add
              </Link>
            </div>
          ))
        ) : org ? (
          <p className="flex items-center gap-2 text-[13px] font-medium text-[#128807]">
            <CircleCheck className="h-[18px] w-[18px] shrink-0" strokeWidth={1.9} aria-hidden="true" />
            Your page is complete.
          </p>
        ) : null}
      </div>
      {org && percent < 100 ? (
        <Link
          href="/org/profile-setup"
          className="cursor-pointer self-end rounded-lg bg-[#ECFDF5] px-3 py-1.5 text-right text-xs font-bold text-[#128807] transition-colors hover:bg-[#D1FAE5] hover:underline"
        >
          Complete page →
        </Link>
      ) : null}
    </div>
  );
}
