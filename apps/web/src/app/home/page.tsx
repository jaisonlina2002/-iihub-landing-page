"use client";

import Link from "next/link";
import AppShell from "@/components/app/AppShell";
import Avatar from "@/components/app/Avatar";
import FeedList from "@/components/app/FeedList";
import { profileSteps, useMe } from "@/components/app/useMe";
import { POST_DOMAINS } from "@/components/landing/content";

/**
 * Home, laid out like the prototype's Social Feed: a heading card, the feed in
 * white rounded cards, and a column of side panels. The left card summarises
 * the profile; the right column says what to finish and what each post type is.
 */

const card = "rounded-2xl border border-slate-200 bg-white shadow-sm";

/** Tile colours for the four post domains, as on the prototype's activity tiles. */
const DOMAIN_TONES = [
  { tile: "bg-indigo-50 text-indigo-600", label: "text-indigo-600" },
  { tile: "bg-emerald-50 text-emerald-600", label: "text-emerald-600" },
  { tile: "bg-amber-50 text-amber-600", label: "text-amber-600" },
  { tile: "bg-sky-50 text-sky-600", label: "text-sky-600" },
] as const;

export default function HomePage() {
  const { me, error } = useMe();

  const steps = me ? profileSteps(me) : [];
  const percent = steps.length ? Math.round((steps.filter((s) => s.done).length / steps.length) * 100) : 0;
  const todo = steps.filter((s) => !s.done);
  const name = me?.username ?? "";

  return (
    <AppShell>
      <div className="mx-auto grid max-w-6xl gap-5 px-4 py-5 sm:px-6 lg:grid-cols-[15rem_minmax(0,1fr)_18rem]">
        <aside aria-label="Your profile" className="lg:sticky lg:top-[132px] lg:self-start">
          <div className={`${card} overflow-hidden`}>
            <div className="h-16 bg-gradient-to-r from-[#0F172A] via-[#1E1B4B] to-[#0F172A]" aria-hidden="true" />
            <div className="-mt-9 px-4 pb-4">
              <Avatar src={me?.avatarUrl} name={name} size={68} className="ring-4 ring-white" />
              <p className="mt-2 truncate text-sm font-extrabold text-[#0F172A]">{name ? `@${name}` : "Your profile"}</p>
              <p className="truncate text-[11px] text-slate-500">{me?.location || "Add your location"}</p>

              <div className="mt-4 rounded-xl bg-emerald-50 p-3">
                <div className="flex justify-between text-[11px] font-bold text-emerald-700">
                  <span>Profile strength</span>
                  <span>{me ? `${percent}%` : "…"}</span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-emerald-100" role="progressbar" aria-label="Profile strength" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
                  <div className="h-full rounded-full bg-emerald-500 transition-all duration-700" style={{ width: `${percent}%` }} />
                </div>
              </div>
            </div>
            <Link href="/account" className="flex items-center gap-2 border-t border-slate-200 px-4 py-3 text-xs font-bold text-slate-700 hover:bg-slate-50">
              <span aria-hidden="true" className="text-sky-500">●</span> Privacy settings
            </Link>
          </div>
        </aside>

        <div className="min-w-0 space-y-5">
          {error ? (
            <p role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
              {error}{" "}
              <Link href="/login" className="font-semibold underline">Log in</Link>
            </p>
          ) : null}

          <div className={`${card} p-5`}>
            <h1 className="text-lg font-extrabold text-[#0F172A]">Home</h1>
            <p className="text-xs text-slate-500">See what is happening across the ecosystem, and share your own work.</p>
          </div>

          <div className={`${card} p-4`}>
            <div className="flex items-center gap-3">
              <Avatar src={me?.avatarUrl} name={name} size={44} />
              <Link href="/create" className="flex min-h-[44px] flex-1 items-center rounded-xl border border-slate-200 bg-slate-50 px-4 text-xs font-semibold text-slate-500 transition hover:bg-slate-100">
                Share a project, idea or opening…
              </Link>
              <Link href="/create" className="inline-flex min-h-[44px] items-center rounded-xl bg-indigo-600 px-4 text-xs font-bold text-white shadow-md shadow-indigo-600/20 transition hover:bg-indigo-700">
                Post
              </Link>
            </div>
          </div>

          <div className={`${card} p-4`}>
            <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-[#0F172A]">
              <span aria-hidden="true" className="text-amber-500">⚡</span> Latest activity
            </h2>
            <FeedList name={name} avatarUrl={me?.avatarUrl} />
          </div>
        </div>

        <aside aria-label="Side panels" className="space-y-5 lg:sticky lg:top-[132px] lg:self-start">
          {me && todo.length > 0 ? (
            <div className={`${card} p-4`}>
              <h2 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-[#0F172A]">
                <span aria-hidden="true" className="text-indigo-500">▮</span> Finish your profile
              </h2>
              <ul className="mt-3 space-y-2">
                {todo.slice(0, 5).map((s) => (
                  <li key={s.label} className="flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-700">Add your {s.label.toLowerCase()}</span>
                    <Link href="/profile-setup" className="rounded-lg bg-emerald-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-emerald-700">
                      Add
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className={`${card} p-4`}>
            <h2 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-[#0F172A]">
              <span aria-hidden="true" className="text-teal-500">▮</span> What you can post
            </h2>
            <ul className="mt-3 space-y-3">
              {POST_DOMAINS.map((d, i) => (
                <li key={d.title} className="flex items-start gap-3">
                  <span aria-hidden="true" className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${DOMAIN_TONES[i % 4].tile}`}>
                    {d.items.length}
                  </span>
                  <span>
                    <span className={`block text-[10px] font-bold uppercase ${DOMAIN_TONES[i % 4].label}`}>{d.title}</span>
                    <span className="block text-[11px] leading-4 text-slate-500">{d.items.slice(0, 3).join(", ")}…</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl bg-gradient-to-br from-[#1E1B4B] to-indigo-700 p-5 text-white shadow-lg">
            <p className="text-[10px] font-bold uppercase tracking-wide text-[#FFB866]">Why a full profile matters</p>
            <p className="mt-2 text-xs leading-5 text-indigo-100">
              A complete profile is visible across the platform: it shows up in search and directories, and people
              can send you collaboration requests.
            </p>
          </div>
        </aside>
      </div>
    </AppShell>
  );
}
