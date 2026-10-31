"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import AppShell from "@/components/app/AppShell";
import Avatar from "@/components/app/Avatar";
import Glyph from "@/components/app/Glyph";
import FeedList from "@/components/app/FeedList";
import { editProfileSection, openProfilePanel, type ProfileSection } from "@/components/app/profileEvents";
import { profileSteps, useMe } from "@/components/app/useMe";
import { POST_DOMAINS } from "@/components/landing/content";
import { feedTags, FEED_DOMAIN_IDS, type FeedPost } from "@/lib/api/feed";
import { creditUi, fetchCreditState, topUpRoute, type CreditState } from "@/lib/posts/credits";
import { postTypeLabel } from "@/lib/posts/types";
import { useDrafts } from "@/lib/posts/useDrafts";
import { usePublishedFeed } from "@/lib/posts/usePublishedFeed";

/**
 * Home, built like the prototype's signed-in feed: a profile and shortcuts
 * column, the feed in the middle, and profile progress, post types and the
 * credit ledger on the right.
 *
 * The middle column has two tabs (M2-5-PST-09): "All posts" is the published
 * feed of everyone on the platform, filtered by domain pills through the API
 * itself; "My drafts" is the account's own drafts feed, exactly as before.
 */

const card = "rounded-2xl border border-slate-200 bg-white shadow-sm";
const label = "text-xs font-extrabold uppercase tracking-wide text-[#0F172A]";

/** Quick starts under the composer, as on the prototype. */
const SHORTCUTS = [
  { label: "Project / Thesis", tone: "text-indigo-600", icon: "M4 6h16M4 12h16M4 18h10" },
  { label: "Startup / MVP", tone: "text-amber-600", icon: "M13 3L4 14h7l-1 7 9-11h-7l1-7z" },
  { label: "Opening / Gig", tone: "text-emerald-600", icon: "M4 8h16v11H4zM9 8V5h6v3" },
  { label: "Challenge", tone: "text-rose-600", icon: "M6 3v18M6 4h12l-3 4 3 4H6" },
] as const;

/** Tile colours for the four post domains, as on the prototype's activity tiles. */
const DOMAIN_TONES = [
  { box: "bg-indigo-50 border-indigo-100", label: "text-indigo-700" },
  { box: "bg-amber-50 border-amber-100", label: "text-amber-700" },
  { box: "bg-emerald-50 border-emerald-100", label: "text-emerald-700" },
  { box: "bg-violet-50 border-violet-100", label: "text-violet-700" },
] as const;

/** Where each missing profile item is filled in. Username belongs to first-time setup only. */
const ITEM_SECTION: Record<string, ProfileSection> = {
  Photo: "about",
  Location: "about",
  "About you": "about",
  Personas: "about",
  Education: "timeline",
  Work: "timeline",
  Skills: "skills",
  Languages: "skills",
};

function AddProfileItem({ label }: { label: string }) {
  const section = ITEM_SECTION[label];
  return section ? (
    <button type="button" onClick={() => editProfileSection(section)} className="cursor-pointer text-[11px] font-bold text-indigo-600 hover:underline">
      Add
    </button>
  ) : (
    <Link href="/profile-setup" className="text-[11px] font-bold text-indigo-600 hover:underline">Add</Link>
  );
}

/** A feed card: type chip, title, excerpt, tag pills, author and date. */
function FeedCard({ post }: { post: FeedPost }) {
  // Nothing rendered ever exceeds the 360px phones: truncation everywhere,
  // every horizontal container is flex-wrap.
  return (
    <article data-testid="feed-post" className="rounded-xl border border-slate-200 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-slate-600">
          {postTypeLabel(post.postType) ?? post.postType}
        </span>
        <span className="truncate text-[10px] text-slate-400">{post.accountType}</span>
      </div>
      {post.title ? <h3 className="mt-1 truncate text-sm font-extrabold text-[#0F172A]">{post.title}</h3> : null}
      {post.excerpt ? <p className="mt-1 break-words text-xs leading-5 text-slate-600">{post.excerpt}</p> : null}
      {feedTags(post).length ? (
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {feedTags(post).map((t) => (
            <li key={t} className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">{t}</li>
          ))}
        </ul>
      ) : null}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2">
          <Avatar src={post.author.avatarUrl ?? undefined} name={post.author.displayName} size={22} />
          <span className="truncate text-[11px] font-bold text-slate-700">{post.author.displayName}</span>
        </span>
        <span className="text-[10px] text-slate-400">
          {new Date(post.publishedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
        </span>
      </div>
    </article>
  );
}

export default function HomePage() {
  const { me, error } = useMe();
  const [credit, setCredit] = useState<CreditState>({ status: "loading" });
  const {
    drafts,
    total: draftCount,
    error: draftsError,
    loadingMore: draftsLoadingMore,
    remove: removeDraft,
    retry: retryDrafts,
    loadMore: loadMoreDrafts,
  } = useDrafts();
  const feed = usePublishedFeed();
  const [tab, setTab] = useState<"all" | "drafts">("all");

  useEffect(() => {
    let cancelled = false;
    fetchCreditState().then((s) => !cancelled && setCredit(s));
    return () => {
      cancelled = true;
    };
  }, []);

  const steps = me ? profileSteps(me) : [];
  const percent = steps.length ? Math.round((steps.filter((s) => s.done).length / steps.length) * 100) : 0;
  const todo = steps.filter((s) => !s.done);
  const name = me?.username ?? "";
  const ui = creditUi(credit);
  const balance = credit.status === "ready" ? credit.summary.balance : null;
  const topUp = topUpRoute();

  // Signed out (the session has ended): a sign-in panel, not a half-rendered feed.
  if (me === null && error) {
    return (
      <AppShell>
        <div className="mx-auto max-w-md px-4 py-16 text-center" style={{ maxWidth: 360 + 48 }}>
          <div className={`${card} p-8`}>
            <h1 className="text-lg font-extrabold text-[#0F172A]">Your session has ended</h1>
            <p className="mt-2 text-sm text-slate-600">{error}</p>
            <p className="mt-1 text-xs text-slate-500">Log in again to see the feed.</p>
            <Link
              href="/login"
              className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-gradient-to-r from-[#FF9933] to-amber-600 px-6 text-xs font-bold text-white hover:brightness-110"
            >
              Log in
            </Link>
          </div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell credits={balance}>
      <div className="mx-auto grid max-w-6xl gap-5 px-4 py-5 sm:px-6 lg:grid-cols-[15rem_minmax(0,1fr)_18rem]">
        <aside aria-label="Your profile" className="space-y-5 lg:sticky lg:top-[132px] lg:self-start">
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
                {percent < 100 ? (
                  <button type="button" onClick={openProfilePanel} className="mt-2 block w-full cursor-pointer text-right text-[11px] font-bold text-emerald-700 hover:underline">
                    Complete profile →
                  </button>
                ) : null}
              </div>
            </div>
            <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs font-bold">
              <button type="button" onClick={openProfilePanel} className="cursor-pointer text-indigo-600 hover:underline">View full profile</button>
              <Link href="/account" className="text-slate-600 hover:text-slate-900">Privacy</Link>
            </div>
          </div>

          <nav aria-label="Your posts" className={`${card} divide-y divide-slate-100 text-xs font-semibold text-slate-700`}>
            <Link href="/create" className="flex items-center justify-between px-4 py-3 hover:bg-slate-50">
              <span className="flex items-center gap-2"><Glyph d="M12 5v14M5 12h14" className="h-3.5 w-3.5 text-amber-500" /> Create post</span>
            </Link>
            <button type="button" onClick={() => setTab("drafts")} className="flex w-full cursor-pointer items-center justify-between px-4 py-3 hover:bg-slate-50">
              <span className="flex items-center gap-2"><Glyph d="M6 3h12v18l-6-4-6 4z" className="h-3.5 w-3.5 text-slate-400" /> My drafts</span>
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-700">{draftCount}</span>
            </button>
          </nav>
        </aside>

        <div className="min-w-0 space-y-5">
          {error && me !== null ? (
            <p role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
              {error}{" "}
              <Link href="/login" className="font-semibold underline">Log in</Link>
            </p>
          ) : null}

          <div className={`${card} p-4`}>
            <h1 className="sr-only">Home</h1>
            <div className="flex items-center gap-3">
              <Avatar src={me?.avatarUrl} name={name} size={44} />
              <Link href="/create" className="flex min-h-[44px] flex-1 items-center rounded-xl border border-slate-200 bg-slate-50 px-4 text-xs font-semibold text-slate-500 transition hover:bg-slate-100">
                Share an engineering project, thesis breakthrough, or open challenge…
              </Link>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-100 pt-3">
              {SHORTCUTS.map((s) => (
                <Link key={s.label} href="/create" className={`inline-flex items-center gap-1.5 text-[11px] font-bold ${s.tone} hover:underline`}>
                  <Glyph d={s.icon} className="h-3.5 w-3.5" /> {s.label}
                </Link>
              ))}
            </div>
            <Link href="/create" className="mt-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FF9933] to-amber-600 px-5 text-xs font-bold text-white shadow-md transition hover:brightness-110">
              <Glyph d="M12 5v14M5 12h14" className="h-3.5 w-3.5" /> Post
            </Link>
          </div>

          <div className={`${card} p-4`}>
            <div role="tablist" aria-label="Feed" className="mb-3 flex flex-wrap gap-2">
              <button
                type="button"
                role="tab"
                aria-selected={tab === "all"}
                onClick={() => setTab("all")}
                className={`min-h-[36px] cursor-pointer rounded-full px-4 text-xs font-extrabold ${tab === "all" ? "bg-[#0F172A] text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
              >
                All posts
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "drafts"}
                onClick={() => setTab("drafts")}
                className={`min-h-[36px] cursor-pointer rounded-full px-4 text-xs font-extrabold ${tab === "drafts" ? "bg-[#0F172A] text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
              >
                My drafts{draftCount > 0 ? ` (${draftCount})` : ""}
              </button>
            </div>

            {tab === "drafts" ? (
              <>
                <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-[#0F172A]">
                  <span aria-hidden="true" className="text-amber-500">⚡</span> My drafts
                </h2>
                <FeedList
                  name={name}
                  avatarUrl={me?.avatarUrl}
                  drafts={drafts}
                  total={draftCount}
                  error={draftsError}
                  loadingMore={draftsLoadingMore}
                  onRemove={removeDraft}
                  onRetry={retryDrafts}
                  onLoadMore={loadMoreDrafts}
                />
              </>
            ) : (
              <>
                <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-[#0F172A]">
                  <span aria-hidden="true" className="text-amber-500">⚡</span> All activity
                </h2>

                {/* Domain pills. Labels come from the landing content (the same
                    names people already know), ids from the feed contract in the
                    same order, so pill N sends domain id N to the API. */}
                <div className="mb-3 flex flex-wrap gap-2" data-testid="domain-pills">
                  <button
                    type="button"
                    onClick={() => feed.setDomain(undefined)}
                    data-active={feed.domain === undefined}
                    className={`min-h-[32px] cursor-pointer rounded-full border px-3 text-[11px] font-bold ${feed.domain === undefined ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}
                  >
                    All
                  </button>
                  {POST_DOMAINS.map((d, i) => {
                    const id = FEED_DOMAIN_IDS[i];
                    const active = feed.domain === id;
                    return (
                      <button
                        key={d.title}
                        type="button"
                        onClick={() => feed.setDomain(active ? undefined : id)}
                        data-active={active}
                        className={`min-h-[32px] min-w-0 max-w-[360px] cursor-pointer rounded-full border px-3 text-[11px] font-bold ${active ? DOMAIN_TONES[i % 4].box + " " + DOMAIN_TONES[i % 4].label + " border-current" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}
                      >
                        {d.title}
                      </button>
                    );
                  })}
                </div>

                {/* The feed's states, one per situation. */}
                {feed.status === "expired" ? (
                  <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                    <p className="font-bold">Your session has ended.</p>
                    <Link href="/login" className="mt-1 inline-block font-semibold underline">Log in again</Link>
                  </div>
                ) : feed.status === "unknown" ? (
                  <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
                    <p className="font-bold">The feed came back in a shape this screen does not understand.</p>
                    <button type="button" onClick={feed.retry} className="mt-1 min-h-[36px] cursor-pointer font-semibold underline">Try again</button>
                  </div>
                ) : feed.status === "unreachable" || feed.status === "error" ? (
                  <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
                    <p className="font-bold">{feed.message || "Could not load the feed."}</p>
                    <button type="button" onClick={feed.retry} className="mt-1 min-h-[36px] cursor-pointer font-semibold underline">Try again</button>
                  </div>
                ) : feed.posts === null ? (
                  <div className="py-8 text-center text-sm text-slate-500" data-testid="feed-loading">Loading the feed…</div>
                ) : feed.posts.length === 0 && feed.total === 0 ? (
                  <div className="py-8 text-center text-sm text-slate-500" data-testid="feed-empty">
                    <p className="font-bold text-slate-700">Nothing published here yet.</p>
                    <p className="mt-1">
                      {feed.domain ? "No published posts in this domain yet." : "No published posts on the platform yet. Be the first — create one."}
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="space-y-3" data-testid="feed-list">
                      {feed.posts.map((p) => (
                        <FeedCard key={p.id} post={p} />
                      ))}
                    </div>
                    {feed.posts.length < feed.total ? (
                      <div className="mt-3 text-center">
                        <button
                          type="button"
                          onClick={feed.loadMore}
                          disabled={feed.loadingMore}
                          data-testid="feed-load-more"
                          className="min-h-[40px] cursor-pointer rounded-xl border border-slate-200 px-5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:text-slate-400"
                        >
                          {feed.loadingMore ? "Loading…" : `Load more (${feed.posts.length} of ${feed.total})`}
                        </button>
                      </div>
                    ) : null}
                  </>
                )}
              </>
            )}
          </div>
        </div>

        <aside aria-label="Side panels" className="space-y-5 lg:sticky lg:top-[132px] lg:self-start">
          <div className={`${card} p-4`}>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-[#0F172A]">Strengthen Profile</h2>
              <span className="text-[11px] font-bold text-emerald-600">{me ? `${percent}% Complete` : "…"}</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-emerald-100" aria-hidden="true">
              <div className="h-full rounded-full bg-emerald-500 transition-all duration-700" style={{ width: `${percent}%` }} />
            </div>
            {me && todo.length > 0 ? (
              <ul className="mt-3 space-y-2">
                {todo.slice(0, 4).map((s) => (
                  <li key={s.label} className="flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-700">Add your {s.label.toLowerCase()}</span>
                    <AddProfileItem label={s.label} />
                  </li>
                ))}
              </ul>
            ) : me ? (
              <p className="mt-3 text-xs text-slate-600">Your profile is complete.</p>
            ) : null}
          </div>

          <div className={`${card} p-4`}>
            <h2 className={label}>What you can post</h2>
            <ul className="mt-3 space-y-2">
              {POST_DOMAINS.map((d, i) => (
                <li key={d.title} className={`rounded-xl border p-2.5 ${DOMAIN_TONES[i % 4].box}`}>
                  <p className={`text-[11px] font-extrabold ${DOMAIN_TONES[i % 4].label}`}>{d.title}</p>
                  <p className="mt-0.5 text-[10px] leading-4 text-slate-600">{d.items.slice(0, 3).join(", ")}…</p>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-indigo-900/40 bg-gradient-to-br from-[#0F172A] to-[#1E1B4B] p-5 text-white shadow-lg">
            <p className="flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-widest text-emerald-300">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Credit ledger
            </p>
            <p className="mt-2 text-sm font-extrabold leading-5">Publishing spends one credit</p>
            <p className="mt-1.5 text-[11px] leading-4 text-slate-300">
              Drafts are free. A credit is used only when a post goes live.
            </p>
            <div className="mt-3 rounded-xl border border-white/10 bg-white/5 p-3">
              <p className="font-mono text-[10px] uppercase tracking-widest text-slate-400">Balance</p>
              <p className="mt-1 text-lg font-extrabold text-[#FF9933]">
                {balance === null ? "—" : `${balance} credit${balance === 1 ? "" : "s"}`}
              </p>
              {ui.show ? <p className="mt-1 text-[11px] text-slate-300">{ui.note}</p> : null}
            </div>
            {topUp ? (
              <Link href={topUp} className="mt-3 flex min-h-[40px] items-center justify-center rounded-xl bg-gradient-to-r from-[#FF9933] to-amber-600 text-xs font-bold text-white hover:brightness-110">
                Top up credits
              </Link>
            ) : (
              <p className="mt-3 text-center text-[11px] text-slate-400">Top up is coming soon.</p>
            )}
          </div>
        </aside>
      </div>
    </AppShell>
  );
}
