"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAccountDetails } from "@/components/account/AccountSections";
import AppShell from "@/components/app/AppShell";
import Avatar from "@/components/app/Avatar";
import CoverPicker from "@/components/app/CoverPicker";
import Glyph from "@/components/app/Glyph";
import PostModal from "@/components/app/PostModal";
import { fetchProfileMetrics, type PostStats, type ProfileMetrics } from "@/lib/api/engagement";
import PostCard from "@/components/app/PostCard";
import FeedList from "@/components/app/FeedList";
import { editProfileSection, openProfilePanel, type ProfileSection } from "@/components/app/profileEvents";
import { profileSteps, useMe } from "@/components/app/useMe";
import { POST_DOMAINS } from "@/components/landing/content";
import { feedTags } from "@/lib/api/feed";
import { fetchFeedCounts, type FeedCounts } from "@/lib/api/feed";
import { fetchPageList, pageHref, pageInitials, type PageListItem } from "@/lib/api/pages";
import { creditUi, fetchCreditState, topUpRoute, type CreditState } from "@/lib/posts/credits";
import { coverStyle } from "@/lib/profile/cover";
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

const card = "rounded-2xl border border-[#c3ceec] bg-white shadow-[0_1px_3px_rgba(30,27,75,0.08)]";

/** Quick starts under the composer, as on the prototype. */
const SHORTCUTS = [
  { label: "Project / Thesis", tone: "text-[#3525cd]", icon: "M9 3h6M10 3v6L4.5 19a1.5 1.5 0 0 0 1.3 2h12.4a1.5 1.5 0 0 0 1.3-2L14 9V3" },
  { label: "Startup / MVP", tone: "text-[#924f00]", icon: "M5 15c-1.5 1.5-2 4-2 5 1 0 3.5-.5 5-2M9 15l-2-2c0-5 4-9 9-10 1 5-3 9-8 9zM14.5 9.5a1 1 0 1 0 0 .01" },
  { label: "Opening / Gig", tone: "text-[#128807]", icon: "M4 8h16v11H4zM9 8V5h6v3" },
  { label: "Challenge", tone: "text-red-600", icon: "M12 15a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM8.5 14L7 21l5-3 5 3-1.5-7" },
] as const;

/** Domain categories matching Stitch screen 93d35ba9662a461abec11089f1d95c54 */
const STITCH_DOMAINS = [
  { id: "academic_research", title: "Academic & Research", fullTitle: "Academic and Research", badge: "bg-[#EEF2FF] text-[#3525cd] border border-[#C7D2FE]/60" },
  { id: "ventures_innovation", title: "Ventures & Innovation", fullTitle: "Ventures and Innovation", badge: "bg-amber-50 text-amber-800 border border-amber-200/60" },
  { id: "talent_opportunities", title: "Talent & Opportunities", fullTitle: "Talent and Opportunities", badge: "bg-[#ECFDF5] text-[#128807] border border-[#A7F3D0]/60" },
  { id: "ecosystem_enablement", title: "Ecosystem & Labs", fullTitle: "Ecosystem and Enablement", badge: "bg-purple-50 text-purple-800 border border-purple-200/60" },
] as const;

/** The four "What you can post" tiles of the design: icon, tint, title and text colours. */
const POST_TILES = [
  { icon: "M3 5h7a2 2 0 0 1 2 2v13a2 2 0 0 0-2-2H3zM21 5h-7a2 2 0 0 0-2 2v13a2 2 0 0 1 2-2h7z", box: "bg-gradient-to-br from-blue-50 to-indigo-50/60 border border-blue-200/80 shadow-xs", title: "text-blue-900", text: "text-blue-950/70" },
  { icon: "M13 3L4 14h7l-1 7 9-11h-7l1-7z", box: "bg-gradient-to-br from-amber-50 to-orange-50/60 border border-amber-200/80 shadow-xs", title: "text-amber-900", text: "text-amber-950/70" },
  { icon: "M4 8h16v11H4zM9 8V5h6v3", box: "bg-gradient-to-br from-emerald-50 to-green-50/60 border border-emerald-200/80 shadow-xs", title: "text-emerald-900", text: "text-emerald-950/70" },
  { icon: "M12 5a2 2 0 1 0 0 .01M5 17a2 2 0 1 0 0 .01M19 17a2 2 0 1 0 0 .01M12 7v4M7 16l4-4M17 16l-4-4", box: "bg-gradient-to-br from-purple-50 to-fuchsia-50/60 border border-purple-200/80 shadow-xs", title: "text-purple-900", text: "text-purple-950/70" },
] as const;

const HEADING = "[font-family:var(--font-outfit),var(--font-inter),sans-serif]";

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

export default function HomePage() {
  const { me, error } = useMe();
  const details = useAccountDetails();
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
  const [sortBy, setSortBy] = useState<"relevant" | "latest" | "endorsed">("relevant");
  const [sortOpen, setSortOpen] = useState(false);
  const [verifiedOnly, setVerifiedOnly] = useState(true);
  // The post opened as a card over the feed, and the counts changed inside it
  // (so the card behind shows the same numbers when it closes).
  const [opened, setOpened] = useState<{ id: string; comment: boolean } | null>(null);
  const [fresh, setFresh] = useState<Record<string, PostStats>>({});
  const closeOpened = useCallback(() => setOpened(null), []);
  // The newest approved institution and organisation pages ("Institutes & Labs").
  const [pagesList, setPagesList] = useState<PageListItem[]>([]);
  // Real post counts per domain for the filter pills (null until read, or when they cannot be).
  const [counts, setCounts] = useState<FeedCounts | null>(null);
  // This person's own numbers for the profile card (null until read, or when they cannot be).
  const [metrics, setMetrics] = useState<ProfileMetrics | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetchPageList(4).then((list) => {
      if (!cancelled) setPagesList(list);
    });
    void fetchFeedCounts().then((c) => {
      if (!cancelled) setCounts(c);
    });
    void fetchProfileMetrics().then((m) => {
      if (!cancelled) setMetrics(m);
    });
    return () => {
      cancelled = true;
    };
  }, []);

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
  const fullName = details?.fullName?.trim() ?? "";
  // The school line of the card: where they study (or last studied), as they wrote it.
  const school = me?.education.find((e) => e.institution.trim() !== "")?.institution.trim() ?? "";
  const ui = creditUi(credit);
  const balance = credit.status === "ready" ? credit.summary.balance : null;
  const topUp = topUpRoute();

  // "Ecosystem Trends": the tags most used in the posts on screen, counted here.
  const trends = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of feed.posts ?? []) {
      const once = feedTags(p)
        .map((t) => t.toLowerCase())
        .filter((t, i, all) => all.indexOf(t) === i);
      for (const tag of once) counts[tag] = (counts[tag] ?? 0) + 1;
    }
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 4);
  }, [feed.posts]);

  const displayedPosts = useMemo(() => {
    if (!feed.posts) return null;
    let list = [...feed.posts];
    if (verifiedOnly) {
      const verifiedList = list.filter(
        (p) =>
          p.accountType === 'institution' ||
          p.accountType === 'organization' ||
          p.details?.ip_status === 'Patented' ||
          p.details?.ip_status === 'Ready for Patent' ||
          p.details?.verified === 'true' ||
          Boolean(p.author?.displayName && !p.author.displayName.toLowerCase().includes('unverified')),
      );
      if (verifiedList.length > 0) {
        list = verifiedList;
      }
    }
    if (sortBy === 'latest') {
      list.sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
    } else if (sortBy === 'endorsed') {
      list.sort((a, b) => (b.stats?.likes ?? 0) + (fresh[b.id]?.likes ?? 0) - ((a.stats?.likes ?? 0) + (fresh[a.id]?.likes ?? 0)));
    }
    return list;
  }, [feed.posts, verifiedOnly, sortBy, fresh]);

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
      <div className="mx-auto grid max-w-[1240px] gap-5 px-4 py-5 sm:px-6 lg:grid-cols-[17rem_minmax(0,1fr)_17.5rem]">
        <aside aria-label="Your profile" className="space-y-5 lg:sticky lg:top-[88px] lg:self-start">
          {/* The profile card, as in the design: cover with the photo on its edge, name, handle, place, school, roles, links */}
          <section aria-label="Your profile card" className="rounded-2xl border border-[#c3ceec] bg-white shadow-card">
            <div className="relative h-24 rounded-t-2xl overflow-hidden" style={coverStyle(me?.coverUrl)}>
              {/* Fallback gradient shown when there is no cover image */}
              {!me?.coverUrl ? (
                <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-br from-[#1E1B4B] via-[#312E81] to-[#3525cd] opacity-95" />
              ) : null}
              <CoverPicker current={me?.coverUrl ?? ""} />
              {me?.avatarUrl ? (
                <Avatar src={me.avatarUrl} name={name} size={56} className="absolute -bottom-7 left-5 shadow-md ring-[3px] ring-white" />
              ) : (
                <span aria-hidden="true" className={`${HEADING} absolute -bottom-7 left-5 flex h-14 w-14 items-center justify-center rounded-full bg-[#FF9933] text-xl font-bold uppercase text-[#0F172A] shadow-md ring-[3px] ring-white`}>
                  {(fullName || name).slice(0, 2) || "·"}
                </span>
              )}
            </div>
            <div className="flex flex-col px-5 pb-5 pt-10">
              <div className="flex items-center gap-1.5">
                <span className={`${HEADING} min-w-0 truncate text-xl font-semibold leading-7 text-[#0b1c30]`}>{fullName || (name ? `@${name}` : "Your profile")}</span>
                {details?.emailVerified ? (
                  <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-[#128807]" fill="currentColor" role="img" aria-label="Verified">
                    <title>Email verified</title>
                    <path d="M23 12l-2.44-2.79.34-3.69-3.61-.82-1.89-3.2L12 2.96 8.6 1.5 6.71 4.69 3.1 5.5l.34 3.7L1 12l2.44 2.79-.34 3.7 3.61.82L8.6 22.5l3.4-1.47 3.4 1.46 1.89-3.19 3.61-.82-.34-3.69L23 12zm-12.91 4.72l-3.8-3.81 1.48-1.48 2.32 2.33 5.85-5.87 1.48 1.48-7.33 7.35z" />
                  </svg>
                ) : null}
              </div>
              {fullName && name ? <span className="text-[13px] text-[#464555]">@{name}</span> : null}
              <span className="mt-1 flex items-center gap-1 text-[13px] text-[#565e74]">
                <Glyph d="M12 21s-7-6.2-7-11a7 7 0 1 1 14 0c0 4.8-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z" className="h-4 w-4 shrink-0" />
                <span className="truncate">{me?.location || "Add your location"}</span>
              </span>
              {school ? <p className="mt-2 text-[13px] font-medium text-[#0b1c30]">{school}</p> : null}
              {me && me.personas.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {me.personas.slice(0, 3).map((persona, index) => (
                    <span key={persona} className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${index === 0 ? "bg-[#e5eeff] text-[#3525cd]" : "bg-[#dae2fd] text-[#5c647a]"}`}>
                      {persona}
                    </span>
                  ))}
                </div>
              ) : null}
              <dl className="mt-4 grid grid-cols-3 rounded-xl overflow-hidden border border-[#E8EEFF] bg-gradient-to-br from-[#EEF2FF] to-[#F5F7FF] text-center" aria-label="Your numbers">
                {[
                  { label: "Posts", value: metrics?.posts },
                  { label: "Likes", value: metrics?.likes },
                  { label: "Reshares", value: metrics?.reshares },
                ].map((item, index) => (
                  <div key={item.label} className={`py-3 ${index === 1 ? "border-x border-[#D5DEFF]" : ""}`}>
                    <dd className={`${HEADING} text-lg font-bold leading-6 ${index === 0 ? "text-[#3525cd]" : "text-[#0b1c30]"}`}>{item.value ?? "—"}</dd>
                    <dt className="text-[11px] font-semibold uppercase tracking-wider text-[#565e74]">{item.label}</dt>
                  </div>
                ))}
              </dl>
              <div className="mt-4 flex items-center justify-between pt-3 text-xs">
                <button type="button" onClick={openProfilePanel} className="cursor-pointer font-semibold text-[#3525cd] transition-colors hover:text-[#4338CA]">
                  View full profile
                </button>
                <Link href="/settings#privacy-visibility" className="flex items-center gap-0.5 text-[#464555] transition-colors hover:text-[#0b1c30]">
                  <Glyph d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" className="h-[15px] w-[15px]" />
                  Privacy
                </Link>
              </div>
            </div>
          </section>

          {pagesList.length > 0 || draftCount > 0 ? (
            <section aria-label="Institutes and Labs" className="rounded-2xl border border-[#c3ceec] bg-gradient-to-b from-white to-[#F8FAFF] p-5 shadow-card">
              <div className="mb-3 flex items-center justify-between">
                <h2 className={`${HEADING} text-[15px] font-semibold text-[#0b1c30]`}>Institutes &amp; Labs</h2>
                <Glyph d="M4 21V5l8-2v18M12 9h8v12M7 8h2M7 12h2M7 16h2M15 13h2M15 17h2M3 21h18" className="h-[18px] w-[18px] text-[#565e74]" />
              </div>
              {pagesList.length > 0 ? (
                <ul className="flex flex-col gap-2">
                  {pagesList.map((page, index) => (
                    <li key={`${page.kind}:${page.slug}`}>
                      <Link
                        href={pageHref(page)}
                        className={`group flex items-center justify-between gap-2 rounded-xl p-2 transition-colors ${index === 0 ? "bg-[#dce9ff]/40 hover:bg-[#dce9ff]" : "hover:bg-[#e5eeff]"}`}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          {page.logoUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={page.logoUrl} alt="" className="h-7 w-7 shrink-0 rounded-lg object-cover" />
                          ) : (
                            <span aria-hidden="true" className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white ${index === 0 ? "bg-[#1E1B4B]" : "bg-[#565e74]"}`}>
                              {pageInitials(page.name)}
                            </span>
                          )}
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium text-[#0b1c30] group-hover:text-[#3525cd]">{page.name}</span>
                            {page.verified ? (
                              <span className="flex items-center gap-1 text-[11px] text-[#128807]">
                                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#128807]" /> Verified
                              </span>
                            ) : (
                              <span className="block truncate text-[11px] text-[#565e74]">{[page.city, page.kind === "institution" ? "Institute" : "Organisation"].filter(Boolean).join(" • ")}</span>
                            )}
                          </span>
                        </span>
                        <Glyph d="M9 6l6 6-6 6" className="h-[18px] w-[18px] shrink-0 text-[#565e74]" />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : null}
              <div className={`${pagesList.length > 0 ? "mt-4 " : ""}flex flex-col gap-1.5`}>
                <button
                  type="button"
                  onClick={() => setTab("drafts")}
                  className="flex w-full cursor-pointer items-center justify-between rounded-lg px-1 py-1 text-[13px] font-medium text-[#464555] transition-colors hover:text-[#3525cd]"
                >
                  <span className="flex items-center gap-2">
                    <Glyph d="M6 3h8l4 4v14H6zM14 3v4h4" className="h-[18px] w-[18px]" />
                    Drafts
                  </span>
                  <span className="rounded-full bg-[#ffdcc2] px-2 py-0.5 text-xs font-bold text-[#2e1500]">{draftCount}</span>
                </button>
              </div>
            </section>
          ) : null}

          {trends.length > 0 ? (
            <section aria-label="Ecosystem Trends" className={`${card} p-5`}>
              <h2 className={`${HEADING} flex items-center gap-2 text-base font-semibold text-[#0b1c30]`}>
                <Glyph d="M12 3c1 3 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z" className="h-5 w-5 text-[#FF9933]" />
                Ecosystem Trends
              </h2>
              <ul className="mt-3 space-y-3.5">
                {trends.map(([tag, count], index) => (
                  <li key={tag} className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#3525cd]">#{tag}</p>
                      <p className="text-xs text-[#565e74]">{count} {count === 1 ? "post" : "posts"} using it</p>
                    </div>
                    {index === 0 ? (
                      <span className="shrink-0 rounded-md bg-[#ffdad6] px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-[#93000a]">Trending</span>
                    ) : index === 1 ? (
                      <span className="shrink-0 rounded-md bg-[#fef3c7] px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-[#92400e]">Hot</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </aside>

        <div className="min-w-0 space-y-5">
          {error && me !== null ? (
            <p role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
              {error}{" "}
              <Link href="/login" className="font-semibold underline">Log in</Link>
            </p>
          ) : null}

          {/* Composer, as in the design */}
          <section aria-label="Create a post" className="flex flex-col gap-3.5 rounded-2xl border border-[#c3ceec] bg-white p-4 shadow-card sm:p-5 border-l-[3px] border-l-[#4f46e5]">
            <h1 className="sr-only">Home</h1>
            <div className="flex items-center gap-3">
              {me?.avatarUrl ? (
                <Avatar src={me.avatarUrl} name={name} size={40} />
              ) : (
                <span aria-hidden="true" className={`${HEADING} flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#FF9933] text-sm font-bold uppercase text-[#0F172A]`}>
                  {(fullName || name).split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("") || "·"}
                </span>
              )}
              <Link
                href="/create"
                className="block w-full overflow-hidden text-ellipsis whitespace-nowrap rounded-xl bg-[#F0F3FF] border border-[#D5DEFF]/60 px-4 py-2.5 text-left text-[13px] text-[#777587] transition-colors hover:bg-[#e5eeff] hover:text-[#0b1c30] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd]"
              >
                Share an engineering project, thesis breakthrough, or open challenge...
              </Link>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-[#e5eeff] pt-2">
              <div className="flex min-w-0 flex-wrap items-center gap-x-0.5 gap-y-0.5">
                {SHORTCUTS.map((s) => (
                  <Link
                    key={s.label}
                    href="/create"
                    className={`flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors hover:bg-[#dce9ff]/50 ${s.tone}`}
                  >
                    <Glyph d={s.icon} className="h-4 w-4" />
                    <span>{s.label}</span>
                  </Link>
                ))}
              </div>
              <Link
                href="/create"
                className="flex shrink-0 items-center gap-1 self-center rounded-xl bg-[#FF9933] px-3.5 py-1.5 text-sm font-semibold text-[#0F172A] shadow-sm transition-colors hover:bg-[#F59E0B]"
              >
                <Glyph d="M12 5v14M5 12h14" className="h-[18px] w-[18px]" />
                <span>Post</span>
              </Link>
            </div>
          </section>

          <div className="space-y-4">
            <div role="tablist" aria-label="Feed" className="sr-only">
              <button
                type="button"
                role="tab"
                aria-selected={tab === "all"}
                onClick={() => setTab("all")}
              >
                All posts
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "drafts"}
                onClick={() => setTab("drafts")}
              >
                My drafts{draftCount > 0 ? ` (${draftCount})` : ""}
              </button>
            </div>

            {tab === "drafts" ? (
              <>
                <div className="flex items-center justify-between rounded-2xl border border-[#c3ceec] bg-white p-4 shadow-card">
                  <div className="flex items-center gap-2">
                    <Glyph d="M6 3h8l4 4v14H6zM14 3v4h4" className="h-5 w-5 text-[#3525cd]" />
                    <h2 className="font-semibold text-[#0b1c30]">My drafts {draftCount > 0 ? `(${draftCount})` : ""}</h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab("all")}
                    className="cursor-pointer rounded-full bg-[#4f46e5] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#4338CA]"
                  >
                    Back to All Activity
                  </button>
                </div>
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
                <h2 className="sr-only">All activity</h2>

                {/* Feed Filter Ribbon (matches Stitch screen 93d35ba9662a461abec11089f1d95c54) */}
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center gap-2 overflow-x-auto no-scrollbar [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden" data-testid="domain-pills">
                    <button
                      type="button"
                      onClick={() => feed.setDomain(undefined)}
                      data-active={feed.domain === undefined}
                      className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold shadow-sm transition-colors ${
                        feed.domain === undefined
                          ? "bg-[#4f46e5] text-white"
                          : "border border-[#E2E8F0] bg-white text-[#464555] hover:bg-[#eff4ff]"
                      }`}
                    >
                      <span>All Activity</span>
                    </button>
                    {STITCH_DOMAINS.map((d) => {
                      const active = feed.domain === d.id;
                      return (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => feed.setDomain(active ? undefined : d.id)}
                          data-active={active}
                          className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold shadow-sm transition-colors ${
                            active
                              ? "bg-[#4f46e5] text-white"
                              : "border border-[#E2E8F0] bg-white text-[#464555] hover:bg-[#eff4ff]"
                          }`}
                        >
                          <span>{d.title}</span>
                          {counts ? (
                            <span
                              className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold ${active ? "bg-white/20 text-white" : d.badge}`}
                            >
                              {counts.domains[d.id] ?? 0}
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>

                  {/* Secondary Sorting & Filter Status */}
                  <div className="flex items-center justify-between px-2 text-xs font-medium text-[#565e74]">
                    <div className="relative flex items-center gap-1.5">
                      <span>Sort by:</span>
                      <button
                        type="button"
                        onClick={() => setSortOpen((o) => !o)}
                        className="flex cursor-pointer items-center gap-0.5 font-semibold text-[#0b1c30] transition hover:text-[#3525cd]"
                      >
                        <span>
                          {sortBy === "relevant"
                            ? "Relevant first"
                            : sortBy === "latest"
                            ? "Latest first"
                            : "Most endorsed"}
                        </span>
                        <Glyph d="M7 10l5 5 5-5z" className="h-4 w-4" />
                      </button>
                      {sortOpen && (
                        <div className="absolute left-10 top-full z-20 mt-1 w-36 rounded-xl border border-[#d5def0] bg-white p-1 shadow-lg">
                          <button
                            type="button"
                            onClick={() => {
                              setSortBy("relevant");
                              setSortOpen(false);
                            }}
                            className={`w-full cursor-pointer rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition ${
                              sortBy === "relevant"
                                ? "bg-[#eff4ff] font-semibold text-[#3525cd]"
                                : "text-[#464555] hover:bg-[#F8FAFC]"
                            }`}
                          >
                            Relevant first
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSortBy("latest");
                              setSortOpen(false);
                            }}
                            className={`w-full cursor-pointer rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition ${
                              sortBy === "latest"
                                ? "bg-[#eff4ff] font-semibold text-[#3525cd]"
                                : "text-[#464555] hover:bg-[#F8FAFC]"
                            }`}
                          >
                            Latest first
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSortBy("endorsed");
                              setSortOpen(false);
                            }}
                            className={`w-full cursor-pointer rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition ${
                              sortBy === "endorsed"
                                ? "bg-[#eff4ff] font-semibold text-[#3525cd]"
                                : "text-[#464555] hover:bg-[#F8FAFC]"
                            }`}
                          >
                            Most endorsed
                          </button>
                        </div>
                      )}
                    </div>
                    <label className="flex cursor-pointer select-none items-center gap-2">
                      <span className="font-medium text-[#0b1c30]">Verified talent only</span>
                      <input
                        type="checkbox"
                        checked={verifiedOnly}
                        onChange={(e) => setVerifiedOnly(e.target.checked)}
                        className="h-4 w-4 cursor-pointer rounded accent-[#4f46e5]"
                      />
                    </label>
                  </div>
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
                  <div className="space-y-5" data-testid="feed-loading" aria-busy="true">
                    <p className="sr-only">Loading the feed…</p>
                    {[0, 1].map((n) => (
                      <div key={n} aria-hidden="true" className="animate-pulse rounded-2xl border border-[#c3ceec] bg-white p-6 shadow-card">
                        <div className="flex items-center gap-3">
                          <div className="h-12 w-12 rounded-full bg-[#e5eeff]" />
                          <div className="flex-1 space-y-2">
                            <div className="h-4 w-2/5 rounded bg-[#e5eeff]" />
                            <div className="h-3 w-3/5 rounded bg-[#eff4ff]" />
                          </div>
                        </div>
                        <div className="mt-5 h-6 w-4/5 rounded bg-[#e5eeff]" />
                        <div className="mt-3 space-y-2">
                          <div className="h-3.5 w-full rounded bg-[#eff4ff]" />
                          <div className="h-3.5 w-11/12 rounded bg-[#eff4ff]" />
                        </div>
                        <div className="mt-5 h-24 rounded-xl bg-[#eff4ff]" />
                      </div>
                    ))}
                  </div>
                ) : feed.posts.length === 0 && feed.total === 0 ? (
                  <div className="rounded-2xl border border-[#c3ceec] bg-white px-6 py-10 text-center shadow-card" data-testid="feed-empty">
                    <span aria-hidden="true" className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#eff4ff] text-[#3525cd]">
                      <Glyph d="M4 6h16M4 12h16M4 18h10" className="h-6 w-6" />
                    </span>
                    <p className={`${HEADING} mt-3 text-base font-semibold text-[#0b1c30]`}>Nothing published here yet.</p>
                    <p className="mt-1 text-sm text-[#565e74]">
                      {feed.domain ? "No published posts in this domain yet." : "No published posts on the platform yet. Be the first — create one."}
                    </p>
                    {feed.domain ? (
                      <button type="button" onClick={() => feed.setDomain(undefined)} className="mt-4 min-h-[40px] cursor-pointer rounded-xl bg-[#eff4ff] px-4 text-sm font-semibold text-[#3525cd] hover:bg-[#e5eeff]">
                        Show all posts
                      </button>
                    ) : null}
                  </div>
                ) : (
                  <>
                    <p className="px-1 text-xs font-medium text-[#565e74]" aria-live="polite">
                      Showing {(displayedPosts ?? feed.posts).length} of {feed.total} {feed.total === 1 ? "post" : "posts"}
                    </p>
                    <div className="space-y-5" data-testid="feed-list">
                      {(displayedPosts ?? feed.posts).map((p) => (
                        <PostCard
                          key={`${p.id}:${fresh[p.id] ? JSON.stringify(fresh[p.id]) : ""}`}
                          post={fresh[p.id] ? { ...p, stats: fresh[p.id] } : p}
                          onOpen={(id, o) => setOpened({ id, comment: o?.comment === true })}
                        />
                      ))}
                    </div>
                    {feed.posts.length >= feed.total && feed.total > 0 ? (
                      <p className="flex items-center gap-3 px-2 py-2 text-xs font-medium text-[#777587]" data-testid="feed-end">
                        <span aria-hidden="true" className="h-px flex-1 bg-[#d5def0]" />
                        You are all caught up
                        <span aria-hidden="true" className="h-px flex-1 bg-[#d5def0]" />
                      </p>
                    ) : null}
                    {feed.posts.length < feed.total ? (
                      <div className="mt-3 text-center">
                        <button
                          type="button"
                          onClick={feed.loadMore}
                          disabled={feed.loadingMore}
                          data-testid="feed-load-more"
                          className="min-h-[44px] cursor-pointer rounded-xl border border-[#E2E8F0] bg-white px-6 text-sm font-semibold text-[#3525cd] shadow-sm transition-colors hover:bg-[#eff4ff] disabled:cursor-not-allowed disabled:text-slate-400"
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

        <aside aria-label="Side panels" className="flex flex-col gap-5 lg:sticky lg:top-[88px] lg:self-start">
          {/* Strengthen Profile: the one place profile strength is shown */}
          <div className="flex flex-col gap-3 rounded-2xl border border-[#c3ceec] bg-white p-5 shadow-card">
            <div className="flex items-center justify-between">
              <span className={`${HEADING} flex items-center gap-2 text-[15px] font-bold text-[#0b1c30]`}>
              {me && percent < 100 ? <span aria-hidden="true" className="h-2 w-2 animate-pulse rounded-full bg-[#FF9933] shadow-[0_0_6px_rgba(255,153,51,0.7)]" /> : null}
              Strengthen Profile
            </span>
              <span className="text-xs font-bold tracking-[0.025em] text-[#128807]">{me ? `${percent}% Complete` : "…"}</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[#e5eeff]" role="progressbar" aria-label="Profile strength" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded-full bg-gradient-to-r from-[#4f46e5] via-[#3525cd] to-[#128807] transition-all duration-700" style={{ width: `${percent}%` }} />
            </div>
            <div className="mt-1 flex flex-col gap-2">
              {me && steps.some((s) => s.done) ? (
                <div className="flex items-center gap-2 text-[13px] font-medium text-[#128807]">
                  <Glyph d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12.5l2.7 2.7L16 9.5" className="h-[18px] w-[18px] shrink-0" />
                  <span className="truncate">{steps.filter((s) => s.done).length} of {steps.length} profile steps done</span>
                </div>
              ) : null}
              {me && todo.length > 0
                ? todo.slice(0, 3).map((s) => (
                    <div key={s.label} className="flex items-center justify-between gap-2 text-[13px] text-[#464555]">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <Glyph d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 8v8M8 12h8" className="h-[18px] w-[18px] shrink-0 text-[#565e74]" />
                        <span className="truncate">Add your {s.label.toLowerCase()}</span>
                      </span>
                      <AddProfileItem label={s.label} />
                    </div>
                  ))
                : me ? (
                    <p className="text-[13px] text-[#464555]">Your profile is complete.</p>
                  ) : null}
            </div>
            {me && percent < 100 ? (
              <button type="button" onClick={openProfilePanel} className="cursor-pointer self-end rounded-lg bg-[#ECFDF5] px-3 py-1.5 text-right text-xs font-bold text-[#128807] transition-colors hover:bg-[#D1FAE5] hover:underline">
                Complete profile →
              </button>
            ) : null}
          </div>

          {/* What You Can Post */}
          <div className="flex flex-col gap-3 rounded-2xl border border-[#c3ceec] bg-white p-5 shadow-card">
            <div className="flex items-center justify-between">
              <span className={`${HEADING} text-[15px] font-bold text-[#0b1c30]`}>What You Can Post</span>
              <Glyph d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01" className="h-[18px] w-[18px] text-[#565e74]" />
            </div>
            <div className="grid grid-cols-1 gap-2 text-xs">
              {POST_DOMAINS.map((d, i) => {
                const tile = POST_TILES[i % 4];
                return (
                  <div key={d.title} className={`flex flex-col rounded-xl p-2.5 ${tile.box}`}>
                    <span className={`flex items-center gap-1.5 font-bold ${tile.title}`}>
                      <Glyph d={tile.icon} className="h-4 w-4 shrink-0" />
                      {d.title}
                    </span>
                    <span className={`mt-0.5 text-[11px] ${tile.text}`}>{d.items.slice(0, 3).join(", ")}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Credit ledger (the design's ledger card, with this platform's own words) */}
          <div className="flex flex-col gap-3 rounded-2xl bg-gradient-to-br from-[#0F172A] via-[#1E1B4B] to-[#0F172A] p-5 text-white shadow-md border border-[#312E81]">
            <div className="flex items-center gap-2">
              <span aria-hidden="true" className="h-2 w-2 animate-pulse rounded-full bg-[#128807] shadow-[0_0_8px_#128807]" />
              <span className="font-mono text-xs font-bold uppercase tracking-wider text-[#A5B4FC]">Sovereign Talent Ledger</span>
            </div>
            <h3 className={`${HEADING} text-base font-bold text-white`}>Verified Indian Engineering Talent</h3>
            <p className="text-[13px] leading-5 text-slate-300">
              Every submission on I2HUB is bound to institutional enrollment or corporate domain verification. Zero synthetic claims, 100% auditable engineering output.
            </p>
            <div className="mt-1 flex flex-col gap-1.5 rounded-xl border border-white/10 bg-white/10 p-3.5 backdrop-blur-md">
              <span className="text-[11px] font-medium text-slate-300">Token Ledger</span>
              <div className="flex items-center justify-between gap-2">
                <span className={`${HEADING} text-base font-bold text-[#FF9933]`}>
                  {balance === null ? "—" : `${balance} Token${balance === 1 ? "" : "s"} Available`}
                </span>
                <span className="text-[11px] text-slate-300">Unlock Schematics</span>
              </div>
              {ui.show ? <span className="text-[11px] text-slate-300">{ui.note}</span> : null}
            </div>
            <Link
              href={topUp || "/wallet"}
              className="mt-1 w-full rounded-xl bg-[#FF9933] hover:bg-[#F59E0B] px-3 py-2.5 text-center text-xs font-bold text-[#0F172A] shadow-md transition-colors"
            >
              Recharge Tokens (UPI)
            </Link>
          </div>

          {/* Footer mini-links */}
          <div className="flex flex-wrap gap-x-3 gap-y-1 px-2 text-xs text-[#565e74]">
            <Link href="/privacy" className="transition-colors hover:text-[#3525cd]">Privacy</Link>
            <span aria-hidden="true">•</span>
            <Link href="/terms" className="transition-colors hover:text-[#3525cd]">Terms</Link>
            <p className="mt-2 w-full text-[11px] text-[#777587]">© 2026 I2HUB. Dedicated to Indian students, colleges and enterprises.</p>
          </div>
        </aside>
      </div>
      {opened ? (
        <PostModal
          postId={opened.id}
          focusComment={opened.comment}
          onClose={closeOpened}
          onStats={(id, s) => setFresh((m) => ({ ...m, [id]: s }))}
        />
      ) : null}
    </AppShell>
  );
}
