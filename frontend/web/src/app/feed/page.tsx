"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useAccountDetails } from "@/features/identity/components/account/AccountSections";
import { displayLocation } from "@/features/profile/location";
import { personaLine, personaMeta } from "@/features/profile/persona";
import AppShell from "@/shared/layout/AppShell";
import { OrgProfileCard, OrgStrengthCard, useOrgSummary } from "@/features/organization/components/OrgFeedCards";
import OrgOwnPosts from "@/features/organization/components/OrgOwnPosts";
import { InviteTeamCard, OrgThisWeekCard } from "@/features/organization/components/OrgFeedPanels";
import { ViewerIsOrgContext } from "@/shared/session/viewerKind";
import Avatar from "@/shared/ui/Avatar";
import CoverPicker from "@/features/profile/components/CoverPicker";
import {
  AtSign, Briefcase, Building2, ChevronRight, CircleCheck, CircleHelp, CirclePlus, FileText, Flame, FlaskConical, GraduationCap,
  LayoutGrid, MapPin, Network, Plus, Rocket, Settings, Trophy, Users, type LucideIcon,
} from "lucide-react";
import { fetchProfileMetrics, type ProfileMetrics } from "@/features/feed/api/engagement";
import PostCard from "@/features/post/components/PostCard";
import DraftList from "@/features/post/components/DraftList";
import { editProfileSection, openProfilePanel, type ProfileSection } from "@/features/profile/components/profileEvents";
import { profileSteps, useMe } from "@/shared/session/useMe";
import { POST_DOMAINS } from "@/features/landing/content";
import { feedTags } from "@/features/feed/api/feed";
import { fetchFeedCounts, type FeedCounts } from "@/features/feed/api/feed";
import { fetchPageList, pageHref, pageInitials, type PageListItem } from "@/features/organization/api/pages";
import { creditUi, fetchCreditState, topUpRoute, type CreditState } from "@/features/wallet/credits";
import { coverStyle } from "@/features/profile/cover";
import { useDrafts } from "@/features/post/useDrafts";
import { usePublishedFeed } from "@/features/feed/usePublishedFeed";
import { usePullToRefresh } from "@/shared/mobile/usePullToRefresh";
import FeedPageSkeleton, { PostListSkeleton } from "@/features/feed/components/FeedSkeleton";
import PullToRefreshIndicator from "@/shared/mobile/PullToRefreshIndicator";
import { copyrightLine } from "@/shared/utils/site";
import AnnouncementBanner from "@/features/post/components/AnnouncementBanner";

/**
 * Home, built like the prototype's signed-in feed: a profile and shortcuts
 * column, the feed in the middle, and profile progress, post types and the
 * credit ledger on the right.
 *
 * The middle column has two tabs (M2-5-PST-09): "All posts" is the published
 * feed of everyone on the platform, filtered by domain pills through the API
 * itself; "My drafts" is the account's own drafts feed, exactly as before.
 */

const card = "rounded-2xl border border-line-strong bg-white shadow-[0_1px_3px_rgba(30,27,75,0.08)]";

/** Quick starts under the composer, as on the prototype. */
const SHORTCUTS: readonly { label: string; tone: string; Icon: LucideIcon }[] = [
  { label: "Project / Thesis", tone: "text-primary", Icon: FlaskConical },
  { label: "Startup / MVP", tone: "text-[#924f00]", Icon: Rocket },
  { label: "Opening / Gig", tone: "text-[#128807]", Icon: Briefcase },
  { label: "Challenge", tone: "text-red-600", Icon: Trophy },
];

/** Domain categories matching Stitch screen 93d35ba9662a461abec11089f1d95c54 */
const STITCH_DOMAINS = [
  { id: "academic_research", title: "Academic & Research", fullTitle: "Academic and Research", Icon: GraduationCap, tone: "text-primary" },
  { id: "ventures_innovation", title: "Ventures & Innovation", fullTitle: "Ventures and Innovation", Icon: Rocket, tone: "text-[#b45f06]" },
  { id: "talent_opportunities", title: "Talent & Opportunities", fullTitle: "Talent and Opportunities", Icon: Briefcase, tone: "text-[#128807]" },
  { id: "ecosystem_enablement", title: "Ecosystem & Labs", fullTitle: "Ecosystem and Enablement", Icon: FlaskConical, tone: "text-[#7e22ce]" },
] as const;

/** The four "What you can post" tiles of the design: icon, tint, title and text colours. */
const POST_TILES: readonly { Icon: LucideIcon; box: string; title: string; text: string }[] = [
  { Icon: GraduationCap, box: "bg-gradient-to-br from-blue-50 to-indigo-50/60 border border-blue-200/80 shadow-xs", title: "text-blue-900", text: "text-blue-950/70" },
  { Icon: Rocket, box: "bg-gradient-to-br from-amber-50 to-orange-50/60 border border-amber-200/80 shadow-xs", title: "text-amber-900", text: "text-amber-950/70" },
  { Icon: Briefcase, box: "bg-gradient-to-br from-emerald-50 to-green-50/60 border border-emerald-200/80 shadow-xs", title: "text-emerald-900", text: "text-emerald-950/70" },
  { Icon: Network, box: "bg-primary-soft border border-primary/15 shadow-xs", title: "text-primary", text: "text-ink/70" },
];

const HEADING = "font-heading";

/** Where each missing profile item is filled in. Username belongs to first-time setup only. */
const ITEM_SECTION: Record<string, ProfileSection> = {
  Photo: "about",
  Location: "about",
  "About you": "about",
  Personas: "about",
  Education: "education",
  Work: "experience",
  Skills: "skills",
  Languages: "skills",
};

function AddProfileItem({ label }: { label: string }) {
  const section = ITEM_SECTION[label];
  return section ? (
    <button type="button" onClick={() => editProfileSection(section)} className="cursor-pointer text-xs font-bold text-indigo-600 hover:underline">
      Add
    </button>
  ) : (
    <Link href="/profile-setup" className="text-xs font-bold text-indigo-600 hover:underline">Add</Link>
  );
}

/** The server's words for a session that has ended (see the API's SESSION_EXPIRED_MESSAGE and the fallback text). */
const SESSION_ENDED = /session (has )?expired|login again|sign in again/i;

export default function HomePage() {
  const router = useRouter();
  const pathname = usePathname() ?? "/feed";
  const { me, error } = useMe();
  const sessionEnded = me === null && error !== null && SESSION_ENDED.test(error);

  // A refresh after the session ran out goes straight to the sign-in page, with its banner.
  // M2-6-17: the page they were on goes with them, so signing in again brings them back to it.
  useEffect(() => {
    if (sessionEnded) router.replace(`/login?error=session_expired&callbackUrl=${encodeURIComponent(pathname)}`);
  }, [sessionEnded, router, pathname]);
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
  // "own" is the organisation's own published posts ("Our posts"), organisation sessions only.
  const [tab, setTab] = useState<"all" | "drafts" | "own">("all");
const draftsView = tab === "drafts";
  const [sortBy, setSortBy] = useState<"newest" | "liked">("newest");
  // Pull down from the top to read the feed again (touch screens). Off in the drafts view.
  const pull = usePullToRefresh({ onRefresh: () => feed.refresh(), disabled: draftsView || me === null });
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

  // An organisation or institute sees its own page and settings here, not a person's profile.
  const isOrg = details?.accountType === "organization" || details?.accountType === "institution";
  const org = useOrgSummary(isOrg);
  const steps = me ? profileSteps(me) : [];
  const percent = steps.length ? Math.round((steps.filter((s) => s.done).length / steps.length) * 100) : 0;
  const todo = steps.filter((s) => !s.done);
  const name = me?.username ?? "";
  const fullName = details?.fullName?.trim() ?? "";
  // The line under the name: where they study or work, worded for their primary persona.
  const whereLine = me ? personaLine(me) : null;
  // The place only: contact details pasted into the location (résumé autofill) are not shown.
  const place = displayLocation(me?.location);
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

  // Sorting only reorders the posts already loaded; the feed itself arrives newest first.
  const displayedPosts = useMemo(() => {
    if (!feed.posts) return null;
    const list = [...feed.posts];
    if (sortBy === "liked") {
      const likes = (p: (typeof list)[number]) => p.stats?.likes ?? 0;
      list.sort((a, b) => likes(b) - likes(a));
    }
    return list;
  }, [feed.posts, sortBy]);

  // Until we know whether the person is signed in (or the session has just ended and we are
  // leaving for the sign-in page), show nothing of the feed, so it never flashes and then goes away.
  if (me === null && (!error || sessionEnded)) {
    return <FeedPageSkeleton />;
  }

  // Signed out for another reason (the server cannot be reached, for example): a panel, not a half-rendered feed.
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
    <ViewerIsOrgContext.Provider value={isOrg}>
    <AppShell variant={isOrg ? "org" : "person"} credits={balance}>
      <PullToRefreshIndicator pull={pull} />
      <div className="mx-auto grid max-w-[1400px] gap-5 px-4 py-5 sm:px-6 lg:grid-cols-[minmax(0,1fr)_19rem] xl:grid-cols-[17rem_minmax(0,1fr)_17.5rem]">
        <aside aria-label="Your profile" className="order-2 space-y-5 lg:order-none lg:col-start-2 lg:row-start-1 xl:sticky xl:top-[88px] xl:col-start-1 xl:max-h-[calc(100vh-104px)] xl:self-start no-scrollbar xl:overflow-y-auto xl:overscroll-contain xl:pb-2">
          {/* The profile card, as in the design: cover with the photo on its edge, name, handle, place, school, roles, links */}
          {isOrg ? (
            <>
              <OrgProfileCard org={org} />
              <Link
                href="/org/dashboard"
                data-testid="org-dashboard-entry"
                className="flex items-center gap-3 rounded-2xl border border-[#c3ceec] bg-white p-4 shadow-card transition-colors hover:bg-[#f4f7ff] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd]"
              >
                <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#eef2ff] text-[#3525cd]">
                  <LayoutGrid className="h-5 w-5" strokeWidth={1.9} />
                </span>
                <span className="min-w-0">
                  <span className="block text-[15px] font-semibold text-[#0b1c30]">Dashboard</span>
                  <span className="block text-xs text-[#565e74]">Live figures, people, applications and settings</span>
                </span>
              </Link>
            </>
          ) : (
            <section aria-label="Your profile card" className="rounded-2xl border border-line-strong bg-white shadow-card">
              <div className="relative aspect-[4/1] w-full">
                <div aria-hidden="true" className="absolute inset-0 overflow-hidden rounded-t-2xl" style={coverStyle(me?.coverUrl)} />
                <CoverPicker current={me?.coverUrl ?? ""} />
                {me?.avatarUrl ? (
                  <Avatar src={me.avatarUrl} name={name} size={56} className="absolute -bottom-7 left-5 shadow-md ring-[3px] ring-white" />
                ) : (
                  <span aria-hidden="true" className={`${HEADING} absolute -bottom-7 left-5 flex h-14 w-14 items-center justify-center rounded-full bg-[#FF9933] text-xl font-bold uppercase text-[#0F172A] shadow-md ring-[3px] ring-white`}>
                    {(fullName || name).slice(0, 2) || "·"}
                  </span>
                )}
              </div>
              <div className="flex flex-col gap-1.5 px-5 pb-5 pt-10">
                <div className="flex items-center gap-1.5">
                  <span className={`${HEADING} min-w-0 truncate text-xl font-semibold leading-7 text-ink`}>{fullName || (name ? `@${name}` : "Your profile")}</span>
                  {details?.emailVerified ? (
                    <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-[#128807]" fill="currentColor" role="img" aria-label="Verified">
                      <title>Email verified</title>
                      <path d="M23 12l-2.44-2.79.34-3.69-3.61-.82-1.89-3.2L12 2.96 8.6 1.5 6.71 4.69 3.1 5.5l.34 3.7L1 12l2.44 2.79-.34 3.7 3.61.82L8.6 22.5l3.4-1.47 3.4 1.46 1.89-3.19 3.61-.82-.34-3.69L23 12zm-12.91 4.72l-3.8-3.81 1.48-1.48 2.32 2.33 5.85-5.87 1.48 1.48-7.33 7.35z" />
                    </svg>
                  ) : null}
                </div>
                {/* Name, @username and place. The email is never shown on this card. */}
                {fullName && name ? (
                  <span className="flex w-full min-w-0 items-center gap-1 text-[13px]" data-testid="profile-username">
                    <AtSign className="h-3.5 w-3.5 shrink-0 text-slate-400" strokeWidth={2} aria-hidden="true" />
                    <span className="min-w-0 flex-1 break-words font-medium text-[#464555]">{name}</span>
                  </span>
                ) : null}
                {/* Contact details saved inside the location (résumé autofill) are not shown. */}
                <span className="flex w-full min-w-0 items-start gap-1 text-[13px]">
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" strokeWidth={1.9} aria-hidden="true" />
                  {/* A long place wraps inside the card instead of running past its edge. */}
                  <span className="min-w-0 flex-1 break-words text-muted">{place || "Add your location"}</span>
                </span>
                {whereLine ? (
                  <p className="text-[13px] font-medium text-ink" data-testid="persona-line">
                    {whereLine}
                  </p>
                ) : null}
                {me && me.personas.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5" aria-label="Roles">
                    {me.personas.slice(0, 3).map((persona) => {
                      const meta = personaMeta(persona);
                      return (
                        <span key={persona} className="inline-flex items-center gap-1 rounded-full bg-[#EEF2FF] px-2 py-0.5 text-xs font-bold text-primary">
                          <meta.Icon className="h-3 w-3" strokeWidth={2.2} aria-hidden="true" />
                          {meta.label}
                        </span>
                      );
                    })}
                  </div>
                ) : null}
                <dl className="mt-4 flex items-stretch border-y border-[#e8edfb] py-2.5 text-ink" aria-label="Your numbers">
                  {[
                    { label: "Posts", value: metrics?.posts, Icon: FileText, tone: "text-primary" },
                    { label: "Connections", value: metrics?.connections, Icon: Users, tone: "text-[#128807]" },
                  ].map((item, index) => (
                    <div key={item.label} title={item.label} className={`flex flex-1 items-center justify-center gap-1.5 ${index > 0 ? "border-l border-[#e8edfb]" : ""}`}>
                      <item.Icon className={`h-4 w-4 ${item.tone}`} strokeWidth={2} aria-hidden="true" />
                      <dd className="font-heading text-sm font-bold leading-5">{item.value ?? "—"}</dd>
                      <dt className="sr-only">{item.label}</dt>
                    </div>
                  ))}
                </dl>
                <div className="mt-4 flex items-center justify-between pt-3 text-xs">
                  <button type="button" onClick={openProfilePanel} className="cursor-pointer font-semibold text-primary transition-colors hover:text-[#4338CA]">
                    View full profile
                  </button>
                  <Link href="/settings" className="flex items-center gap-1 text-[#464555] transition-colors hover:text-ink">
                    <Settings className="h-[15px] w-[15px]" strokeWidth={1.9} aria-hidden="true" />
                    Settings
                  </Link>
                </div>
              </div>
            </section>
          )}

          {pagesList.length > 0 ? (
            <section aria-label="Institutes and Labs" className="rounded-2xl border border-line-strong bg-gradient-to-b from-white to-[#F8FAFF] p-5 shadow-card">
              <div className="mb-3 flex items-center justify-between">
                <h2 className={`${HEADING} text-[15px] font-semibold text-ink`}>Institutes &amp; Labs</h2>
                <Building2 className="h-[18px] w-[18px] text-muted" strokeWidth={1.9} aria-hidden="true" />
              </div>
              {(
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
                            <img loading="lazy" decoding="async" src={page.logoUrl} alt="" className="h-7 w-7 shrink-0 rounded-lg object-cover" />
                          ) : (
                            <span aria-hidden="true" className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white ${index === 0 ? "bg-[#1E1B4B]" : "bg-[#565e74]"}`}>
                              {pageInitials(page.name)}
                            </span>
                          )}
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium text-ink group-hover:text-primary">{page.name}</span>
                            {page.verified ? (
                              <span className="flex items-center gap-1 text-xs text-[#128807]">
                                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#128807]" /> Verified
                              </span>
                            ) : (
                              <span className="block truncate text-xs text-muted">{[page.city, page.kind === "institution" ? "Institute" : "Organisation"].filter(Boolean).join(" • ")}</span>
                            )}
                          </span>
                        </span>
                        <ChevronRight className="h-[18px] w-[18px] shrink-0 text-muted" strokeWidth={1.9} aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : null}

          {trends.length > 0 ? (
            <section aria-label="Ecosystem Trends" className={`${card} p-5`}>
              <h2 className={`${HEADING} flex items-center gap-2 text-base font-semibold text-ink`}>
                <Flame className="h-5 w-5 text-[#FF9933]" strokeWidth={1.9} aria-hidden="true" />
                Ecosystem Trends
              </h2>
              <ul className="mt-3 space-y-3.5">
                {trends.map(([tag, count], index) => (
                  <li key={tag} className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-primary">#{tag}</p>
                      <p className="text-xs text-muted">{count} {count === 1 ? "post" : "posts"} using it</p>
                    </div>
                    {index === 0 && count >= 3 ? (
                      <span className="shrink-0 rounded-md bg-[#ffdad6] px-2 py-1 text-[11px] font-bold uppercase tracking-wide text-[#93000a]">Trending</span>
                    ) : index <= 1 && count >= 2 ? (
                      <span className="shrink-0 rounded-md bg-[#fef3c7] px-2 py-1 text-[11px] font-bold uppercase tracking-wide text-[#92400e]">Hot</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </aside>

        <div className="order-1 min-w-0 space-y-5 lg:order-none lg:col-start-1 lg:row-span-2 lg:row-start-1 xl:col-start-2 xl:row-span-1">
          {error && me !== null ? (
            <p role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
              {error}{" "}
              <Link href="/login" className="font-semibold underline">Log in</Link>
            </p>
          ) : null}

          {/* An institution's announcements to its confirmed students, as an offer-style slider (people only). */}
          {isOrg ? null : <AnnouncementBanner />}

          {/* Composer, as in the design */}
          <section aria-label="Create a post" className="flex flex-col gap-3.5 rounded-2xl border border-line-strong bg-white p-4 shadow-card sm:p-5">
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
                className="block w-full overflow-hidden text-ellipsis whitespace-nowrap rounded-xl bg-[#F0F3FF] border border-[#D5DEFF]/60 px-4 py-2.5 text-left text-[13px] text-[#777587] transition-colors hover:bg-[#e5eeff] hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                Share an engineering project, thesis breakthrough, or open challenge...
              </Link>
            </div>
            <div className="flex flex-col gap-2 border-t border-[#e5eeff] pt-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="grid min-w-0 grid-cols-2 gap-0.5 sm:flex sm:flex-wrap sm:items-center sm:gap-x-0.5 sm:gap-y-0.5">
                {SHORTCUTS.map((s) => (
                  <Link
                    key={s.label}
                    href="/create"
                    className={`flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors hover:bg-[#dce9ff]/50 ${s.tone}`}
                  >
                    <s.Icon className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                    <span>{s.label}</span>
                  </Link>
                ))}
              </div>
              <Link
                href="/create"
                className="flex shrink-0 items-center justify-center gap-1 rounded-xl bg-[#FF9933] px-3.5 py-2.5 text-sm font-semibold text-[#0F172A] shadow-sm transition-colors hover:bg-[#F59E0B] sm:self-center sm:py-1.5"
              >
                <Plus className="h-[18px] w-[18px]" strokeWidth={2.2} aria-hidden="true" />
                <span>Post</span>
              </Link>
            </div>
          </section>

          <div className="space-y-4">
            {/* Feed Filter Ribbon (matches Stitch screen 93d35ba9662a461abec11089f1d95c54).
                Shared by both views so the drafts switcher never disappears
                after switching: it was sr-only - drafts were unreachable by
                sight - and is now a real pill, first in the ribbon, with the
                count when there are drafts. */}
            <div className="flex flex-col gap-2.5">
              <div
                className="-mx-1 flex flex-nowrap items-center gap-2 overflow-x-auto px-1 py-1 [-ms-overflow-style:none] [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:py-0 [&::-webkit-scrollbar]:hidden"
                data-testid="domain-pills"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={draftsView}
                  onClick={() => setTab(draftsView ? "all" : "drafts")}
                  data-testid="my-drafts-pill"
                  className={`inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-4 text-[13px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                    draftsView
                      ? "border-[#0D9488] bg-[#0D9488] text-white"
                      : "border-[#c8ece4] bg-white text-[#0b6b5e] hover:bg-[#effcf9]"
                  }`}
                >
                  <FileText className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                  <span>My drafts</span>
                  {draftCount > 0 ? (
                    <span className={`flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[10px] font-bold tabular-nums ${
                      draftsView ? "bg-white/25 text-white" : "bg-[#0D9488] text-white"
                    }`}>
                      {draftCount}
                    </span>
                  ) : null}
                </button>
                {isOrg ? (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === "own"}
                    onClick={() => setTab(tab === "own" ? "all" : "own")}
                    data-testid="our-posts-pill"
                    className={`inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-4 text-[13px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd] ${
                      tab === "own"
                        ? "border-[#3525cd] bg-[#3525cd] text-white"
                        : "border-[#d5deff] bg-white text-[#2b3a55] hover:bg-[#f4f7ff] hover:text-[#3525cd]"
                    }`}
                  >
                    <FileText className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                    <span>Our posts</span>
                  </button>
                ) : null}
                {[{ id: undefined, title: "All Activity", Icon: LayoutGrid }, ...STITCH_DOMAINS].map((d) => {
                  const active = feed.domain === d.id;
                  const count = d.id && counts ? counts.domains[d.id as keyof typeof counts.domains] ?? null : null;
                  return (
                    <button
                      key={d.id ?? "all"}
                      type="button"
                      onClick={() => feed.setDomain(d.id === undefined || active ? undefined : d.id)}
                      data-active={active}
                      aria-pressed={active}
                      className={`inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-4 text-[13px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                        active ? "border-primary bg-primary text-white" : "border-[#d5deff] bg-white text-[#2b3a55] hover:bg-[#f4f7ff] hover:text-primary"
                      }`}
                    >
                      <d.Icon className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                      <span>{d.title}</span>
                      {count !== null ? (
                        <span className={`flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[10px] font-bold tabular-nums ${
                          active ? "bg-white/25 text-white" : "bg-[#eef2ff] text-primary"
                        }`}>
                          {count}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>

              {/* Sorting: two real orders of the posts on screen */}
              <div className="flex items-center justify-end gap-2 px-0.5 text-xs font-medium text-muted">
                <span id="feed-sort-label" className="self-center leading-none">Sort by</span>
                <div role="radiogroup" aria-labelledby="feed-sort-label" className="inline-flex h-9 items-center rounded-full border border-line-strong bg-white p-0.5 shadow-sm">
                  {([["newest", "Newest"], ["liked", "Most liked"]] as const).map(([value, label]) => {
                    const on = sortBy === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() => setSortBy(value)}
                        className={`h-8 cursor-pointer rounded-full px-3.5 text-xs font-semibold leading-none transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#4f46e5] ${
                          on ? "bg-[#4f46e5] text-white" : "text-[#464555] hover:bg-primary-soft"
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {tab === "drafts" ? (
              <>
                <div className="flex items-center justify-between rounded-2xl border border-line-strong bg-white p-4 shadow-card">
                  <div className="flex items-center gap-2">
                    <FileText className="h-5 w-5 text-primary" strokeWidth={1.9} aria-hidden="true" />
                    <h2 className="font-semibold text-ink">My drafts {draftCount > 0 ? `(${draftCount})` : ""}</h2>
                  </div>
                </div>
                <DraftList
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
            ) : tab === "own" && isOrg ? (
              <>
                <h2 className="sr-only">Our posts</h2>
                <OrgOwnPosts />
              </>
            ) : (
              <>
                <h2 className="sr-only">All activity</h2>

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
                ) : feed.posts === null || feed.refreshing ? (
                  <PostListSkeleton label={feed.refreshing ? "Refreshing the feed…" : "Loading the feed…"} />
                ) : feed.posts.length === 0 && feed.total === 0 ? (
                  <div className="rounded-2xl border border-line-strong bg-white px-6 py-10 text-center shadow-card" data-testid="feed-empty">
                    <span aria-hidden="true" className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary-soft text-primary">
                      <FileText className="h-6 w-6" strokeWidth={1.8} aria-hidden="true" />
                    </span>
                    <p className={`${HEADING} mt-3 text-base font-semibold text-ink`}>Nothing published here yet.</p>
                    <p className="mt-1 text-sm text-muted">
                      {feed.domain ? "No published posts in this domain yet." : "No published posts on the platform yet. Be the first — create one."}
                    </p>
                    {feed.domain ? (
                      <button type="button" onClick={() => feed.setDomain(undefined)} className="mt-4 min-h-[40px] cursor-pointer rounded-xl bg-primary-soft px-4 text-sm font-semibold text-primary hover:bg-[#e5eeff]">
                        Show all posts
                      </button>
                    ) : null}
                  </div>
                ) : (
                  <>
                    <p className="px-1 text-xs font-medium text-muted" aria-live="polite">
                      Showing {(displayedPosts ?? feed.posts).length} of {feed.total} {feed.total === 1 ? "post" : "posts"}
                    </p>
                    {feed.notice ? (
                      <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
                        <span>{feed.notice}</span>
                        <button type="button" onClick={feed.dismissNotice} className="shrink-0 cursor-pointer font-semibold underline">
                          Dismiss
                        </button>
                      </div>
                    ) : null}
                    <div className="space-y-5" data-testid="feed-list">
                      {(displayedPosts ?? feed.posts).map((p) => (
                        <PostCard
                          key={p.id}
                          post={p}
                          onDelete={feed.deletePost}
                          viewerName={fullName || me?.username || ""}
                        />
                      ))}
                    </div>
                    {feed.loadingMore ? <PostListSkeleton count={1} label="Loading more posts…" testId="feed-loading-more" /> : null}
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
                          className="min-h-[44px] cursor-pointer rounded-xl border border-[#E2E8F0] bg-white px-6 text-sm font-semibold text-primary shadow-sm transition-colors hover:bg-primary-soft disabled:cursor-not-allowed disabled:text-slate-400"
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

        <aside aria-label="Side panels" className="order-3 flex flex-col gap-5 lg:order-none lg:col-start-2 lg:row-start-2 xl:sticky xl:top-[88px] xl:col-start-3 xl:row-start-1 xl:max-h-[calc(100vh-104px)] xl:self-start no-scrollbar xl:overflow-y-auto xl:overscroll-contain xl:pb-2">
          {isOrg ? (
            <>
              <OrgThisWeekCard />
              <OrgStrengthCard org={org} />
              <InviteTeamCard />
            </>
          ) : (
            <>
              {/* Strengthen Profile: the one place profile strength is shown */}
              <div className="flex flex-col gap-3 rounded-2xl border border-line-strong bg-white p-5 shadow-card">
                <div className="flex items-center justify-between">
                  <span className={`${HEADING} text-[15px] font-bold text-ink`}>Strengthen Profile</span>
                  <span className="text-xs font-bold tracking-[0.025em] text-[#128807]">{percent}% Complete</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#e5eeff]" role="progressbar" aria-label="Profile strength" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
                  <div className="h-full rounded-full bg-[#128807] transition-all duration-700" style={{ width: `${percent}%` }} />
                </div>
                <div className="mt-1 flex flex-col gap-2">
                  {me && percent < 100 && steps.some((s) => s.done) ? (
                    <div className="flex items-center gap-2 text-[13px] font-medium text-[#128807]">
                      <CircleCheck className="h-[18px] w-[18px] shrink-0" strokeWidth={1.9} aria-hidden="true" />
                      <span className="truncate">{steps.filter((s) => s.done).length} of {steps.length} profile steps done</span>
                    </div>
                  ) : null}
                  {me && todo.length > 0
                    ? todo.slice(0, 3).map((s) => (
                        <div key={s.label} className="flex items-center justify-between gap-2 text-[13px] text-[#464555]">
                          <span className="flex min-w-0 items-center gap-1.5">
                            <CirclePlus className="h-[18px] w-[18px] shrink-0 text-muted" strokeWidth={1.9} aria-hidden="true" />
                            <span className="truncate">Add your {s.label.toLowerCase()}</span>
                          </span>
                          <AddProfileItem label={s.label} />
                        </div>
                      ))
                    : me ? (
                        <p className="flex items-center gap-2 text-[13px] font-medium text-[#128807]">
                          <CircleCheck className="h-[18px] w-[18px] shrink-0" strokeWidth={1.9} aria-hidden="true" />
                          Your profile is complete.
                        </p>
                      ) : null}
                </div>
                {me && percent < 100 ? (
                  <button type="button" onClick={openProfilePanel} className="cursor-pointer self-end rounded-lg bg-[#ECFDF5] px-3 py-1.5 text-right text-xs font-bold text-[#128807] transition-colors hover:bg-[#D1FAE5] hover:underline">
                    Complete profile →
                  </button>
                ) : null}
              </div>
            </>
          )}

          {/* What You Can Post */}
          <div className="flex flex-col gap-3 rounded-2xl border border-line-strong bg-white p-5 shadow-card">
            <div className="flex items-center justify-between">
              <span className={`${HEADING} text-[15px] font-bold text-ink`}>What You Can Post</span>
              <CircleHelp className="h-[18px] w-[18px] text-muted" strokeWidth={1.9} aria-hidden="true" />
            </div>
            <div className="grid grid-cols-1 gap-2 text-xs">
              {POST_DOMAINS.map((d, i) => {
                const tile = POST_TILES[i % 4];
                return (
                  <div key={d.title} className={`flex flex-col rounded-xl p-2.5 ${tile.box}`}>
                    <span className={`flex items-center gap-1.5 font-bold ${tile.title}`}>
                      <tile.Icon className="h-4 w-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                      {d.title}
                    </span>
                    <span className={`mt-0.5 text-xs ${tile.text}`}>{d.items.slice(0, 3).join(", ")}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Credit ledger */}
          <div className="flex flex-col gap-3 rounded-2xl border border-[#312E81] bg-gradient-to-br from-[#0F172A] via-[#1E1B4B] to-[#0F172A] p-5 text-white shadow-md">
            <div className="flex items-center gap-2">
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[#128807]" />
              <span className="tabular-nums text-xs font-bold uppercase tracking-wider text-[#A5B4FC]">Credit ledger</span>
            </div>
            <h3 className={`${HEADING} text-base font-bold text-white`}>Publishing spends one credit</h3>
            <p className="text-[13px] leading-5 text-slate-300">Drafts are free. A credit is used only when a post goes live.</p>
            <div className="mt-1 flex flex-col gap-1 rounded-xl border border-white/10 bg-white/10 p-3.5">
              <span className="text-xs font-medium text-slate-300">Your balance</span>
              <span className={`${HEADING} text-xl font-bold text-[#FF9933]`}>
                {balance === null ? "—" : `${balance} credit${balance === 1 ? "" : "s"}`}
              </span>
              {ui.show ? <span className="text-xs text-slate-300">{ui.note}</span> : null}
            </div>
            <Link
              href="/wallet"
              className="mt-1 flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#FF9933] px-3 text-sm font-semibold text-[#0F172A] shadow-md transition-colors hover:bg-[#F59E0B] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              View wallet
            </Link>
            <p className="text-center text-xs text-slate-400">{topUp ? "You can top up from the wallet." : "Top up is coming soon."}</p>
          </div>

          {/* Footer mini-links */}
          <div className="flex flex-wrap gap-x-3 gap-y-1 px-2 text-xs text-muted">
            <Link href="/privacy" className="transition-colors hover:text-primary">Privacy</Link>
            <span aria-hidden="true">•</span>
            <Link href="/terms" className="transition-colors hover:text-primary">Terms</Link>
            <p className="mt-2 w-full text-xs text-[#777587]" suppressHydrationWarning>{copyrightLine()}. Dedicated to Indian students, colleges and enterprises.</p>
          </div>
        </aside>
      </div>
    </AppShell>
    </ViewerIsOrgContext.Provider>
  );
}
