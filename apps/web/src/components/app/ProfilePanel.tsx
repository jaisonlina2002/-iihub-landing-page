"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { useAccountDetails } from "@/components/account/AccountSections";
import { creditUi, fetchCreditState, type CreditState } from "@/lib/posts/credits";
import { previewEducation, previewExperience, type PreviewEntry } from "@/lib/profile/entries";

import Avatar from "./Avatar";
import { useMe } from "./useMe";

/**
 * The three cards of the prototype's "My Profile" side panel: the profile card
 * (cover, photo, name, About me), the career timeline and ledger activities.
 * It reads only; "Edit" goes to profile setup. Used inside the slide-over
 * opened from the header and on the /profile page, so both look the same.
 */

type TimelineItem = PreviewEntry & { sortYear: number };

const startYear = (years: string) => Number(years.match(/\d{4}/)?.[0] ?? 0);

const DOT_TONES = ["bg-indigo-600", "bg-slate-400", "bg-slate-300"] as const;

export default function ProfilePanel() {
  const { me, error } = useMe();
  const details = useAccountDetails();
  const [credit, setCredit] = useState<CreditState>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    fetchCreditState().then((s) => !cancelled && setCredit(s));
    return () => {
      cancelled = true;
    };
  }, []);

  // Work and study as one timeline, newest first.
  const timeline = useMemo<TimelineItem[]>(() => {
    if (!me) return [];
    return [...me.experience.map(previewExperience), ...me.education.map(previewEducation)]
      .filter((e) => e.title)
      .map((e) => ({ ...e, sortYear: startYear(e.years) }))
      .sort((a, b) => b.sortYear - a.sortYear);
  }, [me]);

  const username = me?.username ?? "";
  const displayName = details?.fullName || (username ? `@${username}` : "Your profile");
  const headline = timeline[0] ? [timeline[0].title, timeline[0].org].filter(Boolean).join(" · ") : "";
  const ui = creditUi(credit);
  const balance = credit.status === "ready" ? credit.summary.balance : null;

  return (
    <div className="flex flex-col gap-4">
      {error ? (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-medium text-rose-700">
          {error}{" "}
          <Link href="/login" className="font-semibold underline">Log in</Link>
        </p>
      ) : null}

      <section aria-label="Profile" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="relative h-20 bg-gradient-to-r from-indigo-500 via-[#0D9488] to-emerald-500">
          <div className="absolute -bottom-7 left-4">
            <Avatar src={me?.avatarUrl} name={username} size={64} className="border-2 border-white shadow-md" />
          </div>
        </div>
        <div className="space-y-3 px-4 pb-4 pt-9">
          <div>
            <div className="flex items-center gap-1.5">
              <h3 className="text-sm font-black text-[#0F172A]">{displayName}</h3>
              {details?.emailVerified ? (
                <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 text-indigo-600" fill="currentColor" role="img" aria-label="Verified">
                  <path d="M10 1.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zm3.7 6.7-4.2 4.2a.75.75 0 0 1-1.06 0L6.3 10.3a.75.75 0 1 1 1.06-1.06l1.6 1.6 3.68-3.7a.75.75 0 1 1 1.06 1.06z" />
                </svg>
              ) : null}
            </div>
            {headline ? <p className="text-[11px] font-medium text-slate-500">{headline}</p> : null}
            <p className="text-[11px] text-slate-500">
              {[username ? `@${username}` : "", me?.location].filter(Boolean).join(" · ")}
            </p>
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50 p-2.5">
            <h4 className="mb-1 block font-mono text-[10px] font-bold uppercase text-indigo-600">About Me</h4>
            {me?.about ? (
              <p className="whitespace-pre-line p-1.5 text-[11px] leading-relaxed text-slate-600">{me.about}</p>
            ) : (
              <p className="p-1.5 text-[11px] text-slate-500">
                Tell people who you are and what you build.{" "}
                <Link href="/profile-setup" className="font-bold text-indigo-600 hover:underline">Add an introduction</Link>
              </p>
            )}
          </div>
        </div>
      </section>

      <section aria-labelledby="panel-timeline" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
          <h3 id="panel-timeline" className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0F172A]">
            <span aria-hidden="true" className="text-indigo-600">⛓</span> Career Timeline
          </h3>
          <Link href="/profile-setup" className="text-[10px] font-bold text-indigo-600 hover:text-indigo-800">Edit</Link>
        </div>
        {timeline.length > 0 ? (
          <ol className="relative space-y-4 border-l border-slate-200 pl-4">
            {timeline.map((item, i) => (
              <li key={`${item.title}-${item.org}-${i}`} className="relative">
                <span aria-hidden="true" className={`absolute -left-[20.5px] top-1 h-2.5 w-2.5 rounded-full border-2 border-white ${DOT_TONES[Math.min(i, 2)]}`} />
                {item.years ? <div className="font-mono text-[11px] font-bold text-slate-500">{item.years}</div> : null}
                <h4 className="text-xs font-bold text-[#0F172A]">{item.title}</h4>
                {item.org ? <p className="text-[10px] text-slate-500">{item.org}</p> : null}
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-[11px] text-slate-500">
            Nothing here yet.{" "}
            <Link href="/profile-setup" className="font-bold text-indigo-600 hover:underline">Add education or work</Link>
          </p>
        )}
      </section>

      <section aria-labelledby="panel-ledger" className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h3 id="panel-ledger" className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0F172A]">
          <span aria-hidden="true" className="text-indigo-600">≡</span> Ledger Activities
        </h3>
        <div className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 p-2 text-[10px]">
          <div>
            <span className="font-bold text-slate-800">Credit balance</span>
            {ui.show ? <p className="font-mono text-[10px] text-slate-500">{ui.accountType}</p> : null}
          </div>
          <span className="font-mono text-[11px] font-extrabold text-emerald-700">
            {balance === null ? "—" : `${balance} credit${balance === 1 ? "" : "s"}`}
          </span>
        </div>
        <p className="text-[11px] text-slate-500">A full history of credits added and spent is coming soon.</p>
      </section>
    </div>
  );
}
