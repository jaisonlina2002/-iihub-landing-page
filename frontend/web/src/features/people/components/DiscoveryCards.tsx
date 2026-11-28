'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { BadgeCheck, BriefcaseBusiness, Flame, Laptop, Sparkles, Users, type LucideIcon } from 'lucide-react';

import { discoverPeople, personHref, type DiscoveredPerson } from '@/features/profile/api/people';

const CARD = 'flex flex-col gap-3 rounded-2xl border border-line-strong bg-white p-4 shadow-card sm:p-5';
const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';

/** The four feed sidebar cards. Every item comes from live platform data. */
export default function DiscoveryCards({ trends }: { trends: readonly (readonly [string, number])[] }) {
  return (
    <>
      <EcosystemTrendsCard trends={trends} />
      <PeopleCard
        role="mentor"
        title="Recommended Mentors"
        Icon={Users}
        empty="No mentors have set up a profile yet."
      />
      <PeopleCard
        role="freelancer"
        title="Freelancers for Hire"
        Icon={Laptop}
        empty="No freelancers have set up a profile yet."
      />
      <PeopleCard
        role="investor"
        title="Angel Investors"
        Icon={BriefcaseBusiness}
        empty="No investors have set up a profile yet."
      />
    </>
  );
}

function CardHeading({ title, Icon }: { title: string; Icon: LucideIcon }) {
  return (
    <h2 className="flex items-center gap-2 font-heading text-[15px] font-bold text-ink">
      <Icon className="h-[18px] w-[18px] shrink-0 text-primary" strokeWidth={1.9} aria-hidden="true" />
      <span className="truncate">{title}</span>
    </h2>
  );
}

function EcosystemTrendsCard({ trends }: { trends: readonly (readonly [string, number])[] }) {
  return (
    <section aria-label="Ecosystem Trends" className={CARD}>
      <CardHeading title="Ecosystem Trends" Icon={Flame} />
      {trends.length === 0 ? (
        <p className="text-sm leading-5 text-muted">No active topics yet — be the first to post.</p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {trends.map(([tag, count], index) => (
            <li key={tag} className="flex min-w-0 items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-primary">#{tag}</p>
                <p className="text-xs text-muted">{count} {count === 1 ? 'post' : 'posts'}</p>
              </div>
              {index === 0 && count >= 3 ? (
                <span className="shrink-0 rounded-md bg-[#ffdad6] px-2 py-1 text-xs font-bold uppercase tracking-wide text-[#93000a]">Trending</span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function PeopleCard({
  role,
  title,
  Icon,
  empty,
}: {
  role: 'mentor' | 'freelancer' | 'investor';
  title: string;
  Icon: LucideIcon;
  empty: string;
}) {
  const [people, setPeople] = useState<DiscoveredPerson[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    discoverPeople(role)
      .then((data) => {
        if (!cancelled) setPeople(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (!cancelled) setPeople([]);
      });
    return () => {
      cancelled = true;
    };
  }, [role]);

  return (
    <section aria-label={title} className={CARD}>
      <CardHeading title={title} Icon={Icon} />
      {people === null ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : people.length === 0 ? (
        <p className="text-sm leading-5 text-muted">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {people.map((person) => (
            <li key={person.id} className="flex min-w-0 items-start gap-2.5">
              <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#EEF2FF] text-xs font-bold text-primary">
                {person.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img loading="lazy" decoding="async" src={person.avatarUrl} alt="" className="h-full w-full object-cover" />
                ) : (
                  person.name.slice(0, 2).toUpperCase()
                )}
              </span>
              <div className="min-w-0 flex-1">
                <Link href={personHref(person.username)} className={`flex flex-wrap items-center gap-1 break-words text-sm font-semibold text-ink hover:underline ${FOCUS}`}>
                  <span className="min-w-0 break-words">{person.name}</span>
                  {person.verified ? <BadgeCheck className="h-4 w-4 shrink-0 text-[#128807]" strokeWidth={1.9} aria-label="Verified" /> : null}
                </Link>
                {person.headline ? <p className="truncate text-xs text-muted">{person.headline}</p> : null}
                {person.skills.length > 0 ? (
                  <p className="mt-0.5 truncate text-xs text-muted">{person.skills.join(' · ')}</p>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="flex items-center gap-1.5 border-t border-slate-100 pt-2 text-xs text-muted">
        <Sparkles className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
        Ranked from live profiles on IIHub
      </p>
    </section>
  );
}
