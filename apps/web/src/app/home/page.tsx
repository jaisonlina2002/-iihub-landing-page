"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import AppShell from "@/components/app/AppShell";
import { getProfileSetup, type ProfileSetupData } from "@/lib/api/profileSetup";
import { loadDrafts } from "@/lib/posts/drafts";

/**
 * Home: where a person lands after verifying their code or finishing profile
 * setup. A greeting, how complete the profile is, and the next things to do.
 */

/** The nine parts of a profile, the same ones the profile-setup preview counts. */
function profileSteps(data: ProfileSetupData) {
  return [
    { label: "Username", done: data.username.trim() !== "" },
    { label: "Photo", done: data.avatarUrl !== "" },
    { label: "Location", done: data.location.trim() !== "" },
    { label: "About you", done: data.about.trim() !== "" },
    { label: "Personas", done: data.personas.length > 0 },
    { label: "Education", done: data.education.length > 0 },
    { label: "Work", done: data.experience.length > 0 },
    { label: "Skills", done: data.skills.length > 0 },
    { label: "Languages", done: data.languages.some((l) => l.name.trim() !== "") },
  ];
}

const card =
  "group flex flex-col rounded-2xl p-5 ring-1 transition hover:-translate-y-0.5 hover:shadow-lg focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/50";

export default function HomePage() {
  const [data, setData] = useState<ProfileSetupData | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [drafts, setDrafts] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setDrafts(loadDrafts().length);
    getProfileSetup()
      .then((d) => !cancelled && setData(d))
      .catch((e: unknown) => {
        if (!cancelled) setFailed(e instanceof Error ? e.message : "Something went wrong.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const steps = data ? profileSteps(data) : [];
  const done = steps.filter((s) => s.done).length;
  const percent = steps.length ? Math.round((done / steps.length) * 100) : 0;
  const next = steps.find((s) => !s.done);

  return (
    <AppShell>
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {failed ? (
          <p role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm font-medium text-rose-700">
            {failed.toLowerCase().includes("sign in") || failed.toLowerCase().includes("expired") ? (
              <>
                {failed} <Link href="/login" className="font-semibold underline">Log in</Link>
              </>
            ) : (
              failed
            )}
          </p>
        ) : null}

        <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-900 p-6 text-white shadow-xl shadow-slate-900/20 sm:p-8">
          <div aria-hidden="true" className="absolute -right-16 -top-20 h-64 w-64 rounded-full bg-[#FF9933]/25 blur-3xl" />
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#FFB866]">Home</p>
          <h1 className="font-heading mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">
            {data?.username ? `Welcome back, @${data.username}` : "Welcome to IIHub"}
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-6 text-slate-300">
            Share your work, see what others are building and keep your profile
            ready for the people who find you.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link href="/create" className="inline-flex min-h-[44px] items-center rounded-xl bg-[#FF9933] px-5 text-sm font-bold text-slate-900 transition hover:bg-[#ffa94d]">
              Create a post
            </Link>
            <Link href="/feed" className="inline-flex min-h-[44px] items-center rounded-xl border border-white/25 px-5 text-sm font-semibold text-white transition hover:bg-white/10">
              Open the feed
            </Link>
          </div>
        </section>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Link href="/profile-setup" className={`${card} bg-emerald-50 ring-emerald-200 hover:shadow-emerald-900/10`}>
            <span className="text-xs font-bold uppercase tracking-wide text-emerald-700">Your profile</span>
            <span className="font-heading mt-2 text-4xl font-extrabold text-slate-900">{data ? `${percent}%` : "…"}</span>
            <span className="mt-3 h-2 overflow-hidden rounded-full bg-emerald-100" role="progressbar" aria-label="Profile completeness" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
              <span className="block h-full rounded-full bg-emerald-500 transition-all duration-700" style={{ width: `${percent}%` }} />
            </span>
            <span className="mt-3 text-sm text-slate-600">
              {data ? (next ? `Next: add your ${next.label.toLowerCase()}` : "Everything is filled in") : "Loading…"}
            </span>
          </Link>

          <Link href="/create" className={`${card} bg-amber-50 ring-amber-200 hover:shadow-amber-900/10`}>
            <span className="text-xs font-bold uppercase tracking-wide text-amber-800">Create post</span>
            <span className="font-heading mt-2 text-xl font-bold text-slate-900">Share a project, idea or opening</span>
            <span className="mt-auto pt-3 text-sm text-slate-600">15 post types to choose from</span>
          </Link>

          <Link href="/feed" className={`${card} bg-indigo-50 ring-indigo-200 hover:shadow-indigo-900/10`}>
            <span className="text-xs font-bold uppercase tracking-wide text-indigo-700">Feed</span>
            <span className="font-heading mt-2 text-xl font-bold text-slate-900">See what is happening</span>
            <span className="mt-auto pt-3 text-sm text-slate-600">
              {drafts > 0 ? `${drafts} draft${drafts === 1 ? "" : "s"} saved on this device` : "Your drafts and updates"}
            </span>
          </Link>

          <Link href="/account" className={`${card} bg-sky-50 ring-sky-200 hover:shadow-sky-900/10`}>
            <span className="text-xs font-bold uppercase tracking-wide text-sky-700">Privacy</span>
            <span className="font-heading mt-2 text-xl font-bold text-slate-900">Choose who sees your profile</span>
            <span className="mt-auto pt-3 text-sm text-slate-600">Public, private or custom</span>
          </Link>
        </div>

        {data && steps.some((s) => !s.done) ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="todo-heading">
            <h2 id="todo-heading" className="font-heading text-lg font-bold text-slate-900">Finish your profile</h2>
            <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {steps.map((s) => (
                <li key={s.label} className={`flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium ${s.done ? "bg-emerald-50 text-emerald-800" : "bg-slate-50 text-slate-700"}`}>
                  <span aria-hidden="true" className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold ${s.done ? "bg-emerald-500 text-white" : "border-2 border-slate-300"}`}>
                    {s.done ? "✓" : ""}
                  </span>
                  {s.label}
                </li>
              ))}
            </ul>
            <Link href="/profile-setup" className="mt-5 inline-flex min-h-[44px] items-center rounded-xl bg-brand-navy px-5 text-sm font-semibold text-white transition hover:bg-brand-ink">
              Continue profile setup
            </Link>
          </section>
        ) : null}
      </div>
    </AppShell>
  );
}
