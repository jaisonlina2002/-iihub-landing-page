"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import AppShell from "@/components/app/AppShell";
import { POST_DOMAINS } from "@/components/landing/content";
import { loadDrafts, removeDraft, type PostDraft } from "@/lib/posts/drafts";

/**
 * Feed: a stream of posts, filtered by domain. Posts from other people need
 * the posts service, which does not exist yet; until then this shows the
 * person's own drafts (saved on this device) and an honest empty state.
 */

const TONES: Record<string, string> = {
  "Academic and Research": "bg-indigo-50 text-indigo-800 ring-indigo-200",
  "Ventures and Innovation": "bg-emerald-50 text-emerald-800 ring-emerald-200",
  "Talent and Opportunities": "bg-amber-50 text-amber-900 ring-amber-200",
  "Ecosystem and Enablement": "bg-sky-50 text-sky-800 ring-sky-200",
};

const domainOf = (type: string) => POST_DOMAINS.find((d) => d.items.includes(type))?.title ?? "";

export default function FeedPage() {
  const [drafts, setDrafts] = useState<PostDraft[] | null>(null);
  const [filter, setFilter] = useState<string>("All");

  useEffect(() => setDrafts(loadDrafts()), []);

  const shown = useMemo(
    () => (drafts ?? []).filter((d) => filter === "All" || domainOf(d.type) === filter),
    [drafts, filter],
  );

  function remove(id: string) {
    removeDraft(id);
    setDrafts(loadDrafts());
  }

  return (
    <AppShell>
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section aria-labelledby="feed-heading" className="space-y-5">
          <header className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 id="feed-heading" className="font-heading text-3xl font-extrabold tracking-tight text-slate-900">Feed</h1>
              <p className="mt-1 text-sm text-slate-600">Posts from across the IIHub ecosystem.</p>
            </div>
            <Link href="/create" className="inline-flex min-h-[44px] items-center rounded-xl bg-[#FF9933] px-5 text-sm font-bold text-slate-900 transition hover:bg-[#ffa94d]">
              Create post
            </Link>
          </header>

          <div role="group" aria-label="Filter by domain" className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
            {["All", ...POST_DOMAINS.map((d) => d.title)].map((name) => (
              <button key={name} type="button" onClick={() => setFilter(name)} aria-pressed={filter === name}
                className={`min-h-[40px] shrink-0 cursor-pointer whitespace-nowrap rounded-full px-4 text-sm font-semibold transition-colors ${filter === name ? "bg-slate-900 text-white" : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"}`}>
                {name}
              </button>
            ))}
          </div>

          {drafts === null ? <p className="text-sm text-slate-500">Loading…</p> : null}

          {drafts !== null && shown.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
              <p className="font-heading text-lg font-bold text-slate-900">
                {drafts.length === 0 ? "Nothing here yet" : "No posts in this domain"}
              </p>
              <p className="mx-auto mt-2 max-w-sm text-sm text-slate-600">
                Posts from other people will appear here once posting opens. You can start by writing your first one.
              </p>
              <Link href="/create" className="mt-5 inline-flex min-h-[44px] items-center rounded-xl bg-brand-navy px-5 text-sm font-semibold text-white hover:bg-brand-ink">
                Create your first post
              </Link>
            </div>
          ) : null}

          <ul className="space-y-4">
            {shown.map((d) => (
              <li key={d.id}>
                <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className={`rounded-full px-3 py-1 text-xs font-bold ring-1 ${TONES[domainOf(d.type)] ?? "bg-slate-50 text-slate-700 ring-slate-200"}`}>{d.type}</span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-slate-600">Draft on this device</span>
                  </div>
                  <h2 className="font-heading mt-3 text-xl font-bold text-slate-900">{d.title}</h2>
                  <p className="mt-2 whitespace-pre-line text-sm leading-6 text-slate-700">{d.body}</p>
                  {d.tags.length > 0 ? (
                    <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Tags">
                      {d.tags.map((t) => <li key={t} className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">#{t}</li>)}
                    </ul>
                  ) : null}
                  <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                    <time dateTime={d.createdAt}>{new Date(d.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</time>
                    <button type="button" onClick={() => remove(d.id)} className="cursor-pointer font-semibold text-rose-600 hover:underline">Delete draft</button>
                  </div>
                </article>
              </li>
            ))}
          </ul>
        </section>

        <aside aria-label="About the feed" className="space-y-4">
          <div className="rounded-2xl bg-gradient-to-br from-slate-900 to-indigo-900 p-5 text-white">
            <p className="text-xs font-bold uppercase tracking-wide text-[#FFB866]">Coming soon</p>
            <p className="font-heading mt-2 text-lg font-bold">Follow people and organisations</p>
            <p className="mt-2 text-sm leading-6 text-slate-300">Posts from the pages you follow will show up here, newest first.</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Post types</p>
            <ul className="mt-3 space-y-3">
              {POST_DOMAINS.map((d) => (
                <li key={d.title}>
                  <p className="text-sm font-semibold text-slate-900">{d.title}</p>
                  <p className="text-xs leading-5 text-slate-500">{d.items.join(" · ")}</p>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </AppShell>
  );
}
