import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { feedTags, type FeedPost } from "@/features/feed/api/feed";
import { fetchPostDetail, setLike } from "@/features/feed/api/engagement";
import { cardView, fieldText, IP_INDEPENDENCE_NOTICE, patentDetailsOf, teamMembersOf, type CardFact, type CardView } from "@/features/post/post-schema";
import { postTypeLabel } from "@/features/post/types";
import { initialsOf } from "@/shared/utils/text";

import Glyph from "../../../shared/ui/Glyph";
import ProfileDrawer from "../../profile/components/ProfileDrawer";
import PostAuthorsDrawer from "./PostAuthorsDrawer";
import PostCardTabs from "./PostCardTabs";
import PostOptionsMenu from "./PostOptionsMenu";
import FollowButton from "@/features/relationship/components/FollowButton";
import ConnectButton from "@/features/relationship/components/ConnectButton";
import MessageButton from "@/features/messaging/components/MessageButton";
import PostMedia from "./PostMedia";
import { formatDate } from "@/shared/utils/preferences";
import { ArrowRight, CalendarDays, ChevronDown, CircleCheck, Coins, Cpu, Globe, Heart, Lock, Megaphone, Timer, Users } from "lucide-react";
import VerifiedTick from "@/shared/ui/VerifiedTick";

/**
 * One published post, drawn like the Stitch "Vibrant Bharat Tech" feed:
 *
 *   avatar, name, verified entity tick, time, category pills
 *   the mentor pill and the "Team Project" badge (prototype panel)
 *   an info strip (institution, status...)
 *   title
 *   text
 *   visual banner / cover picture with prototype badge
 *   the middle block: 3-column KPI container, a check list, a stage stepper, or a fact grid
 *   #tags - with "Edit Project" on the author's own post
 *   footer: deadline and CTA button
 *   the five-tab workspace: Public Reviews, Team Live Chat, Research Blogs,
 *   Code & Document Hub, Share & Promote
 *   ---------------------------------------------------------------------
 *   footer: a Like button with its count, the engagement counts as plain
 *   text (Endorse, Discuss, Reshare and Share stay off the feed card) and
 *   the Connect CTA
 *
 * The author block opens the left profile drawer straight into the author's
 * full profile; the "Team Project" badge opens the same drawer on the team
 * (one member goes straight to that profile, several show the list).
 */

const PATH = {
  lock: "M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4",
  chip: "M9 3v2M15 3v2M9 19v2M15 19v2M3 9h2M3 15h2M19 9h2M19 15h2M7 7h10v10H7z",
  check: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12.5l2.7 2.7L16 9.5",
  globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18",
  users: "M16 11a4 4 0 1 0-8 0M3 20a6 6 0 0 1 12 0M17 4a4 4 0 0 1 0 7M21 20a6 6 0 0 0-4-5.6",
  userTie:
    "M12 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2M12 11l-1.5 3.5L12 21l1.5-6.5z",
  timer: "M12 8v5l3 2M9 2h6M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16z",
  coins: "M12 3c4.4 0 8 1.3 8 3s-3.6 3-8 3-8-1.3-8-3 3.6-3 8-3zM4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6",
  heart: "M12 21s-7.5-4.6-9.6-9.3C.9 8.2 3 4.5 6.6 4.5c2 0 3.6 1 5.4 3 1.8-2 3.4-3 5.4-3 3.6 0 5.7 3.7 4.2 7.2C19.5 16.4 12 21 12 21z",
  event: "M7 3v3M17 3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v14H4V6a1 1 0 0 1 1-1z",
  shield: "M12 3l6 3v5c0 4.4-3.4 8.2-6 9-2.6-.8-6-4.6-6-9V6l6-3z",
  arrow: "M5 12h14M13 6l6 6-6 6",
} as const;

// The pill glyphs as lucide icons (the shared component library), so the
// cards inherit the same stroke and sizing everywhere.
const PILL_ICON = {
  lock: Lock,
  chip: Cpu,
  check: CircleCheck,
  globe: Globe,
  users: Users,
  timer: Timer,
  coins: Coins,
  heart: Heart,
  event: CalendarDays,
} as const;

/** The pill colours of the design. */
export const TONE = {
  amber: "bg-amber-50 text-amber-800 border border-amber-200",
  indigo: "bg-[#EEF2FF] text-primary border border-[#C7D2FE]",
  green: "bg-[#ECFDF5] text-[#128807] border border-[#A7F3D0]",
  blue: "bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE]",
  brown: "bg-amber-50 text-[#924f00] border border-amber-200",
  red: "bg-rose-50 text-rose-800 border border-rose-200",
} as const;

/** The button colours of the design. */
export const BUTTON = {
  saffron: "bg-[#FF9933] text-[#0F172A] hover:bg-[#F59E0B] font-semibold shadow-sm",
  primary: "bg-primary text-white hover:bg-primary-hover font-semibold shadow-sm",
  green: "bg-[#128807] text-white hover:bg-[#0f6f06] font-semibold shadow-sm",
  brown: "bg-[#924f00] text-white hover:bg-[#6f3b00] font-semibold shadow-sm",
} as const;

export interface Look {
  avatar: string;
  square: boolean;
  button: keyof typeof BUTTON;
  pill: { tone: keyof typeof TONE; icon?: keyof typeof PILL_ICON; mono?: boolean; text: (f: (key: string) => string, v: CardView) => string };
}

export const LOOKS: Record<string, Look> = {
  ug_stem_project: { avatar: "bg-primary text-white", square: false, button: "primary", pill: { tone: "amber", icon: "lock", mono: true, text: (f, v) => (f("ipProtection") ? `IP: ${f("ipProtection")}` : v.badge ? `Stage: ${v.badge}` : "") } },
  pg_project: { avatar: "bg-[#1E1B4B] text-white", square: false, button: "primary", pill: { tone: "indigo", icon: "chip", mono: true, text: (_f, v) => (v.badge ? `Stage: ${v.badge}` : "") } },
  thesis: { avatar: "bg-primary text-white", square: false, button: "primary", pill: { tone: "green", icon: "check", mono: true, text: (_f, v) => (v.badge ? `Thesis: ${v.badge}` : "") } },
  research_paper: { avatar: "bg-primary text-white", square: false, button: "primary", pill: { tone: "blue", icon: "globe", mono: true, text: (_f, v) => (v.badge ? `Paper: ${v.badge}` : "") } },
  startup_idea: { avatar: "bg-[#924f00]/20 text-[#924f00]", square: false, button: "brown", pill: { tone: "brown", icon: "users", text: (f, v) => (f("lookingFor") ? `Looking for: ${f("lookingFor")}` : v.badge ? `Stage: ${v.badge}` : "") } },
  startup_venture: { avatar: "bg-[#924f00] text-white", square: false, button: "saffron", pill: { tone: "green", icon: "check", mono: true, text: (_f, v) => (v.badge ? `Stage: ${v.badge}` : "") } },
  problem_statement: { avatar: "bg-[#0F172A] text-white", square: true, button: "saffron", pill: { tone: "red", icon: "timer", text: (f, v) => (v.deadline ? `Closes ${v.deadline.value}${f("bounty") ? ` • Prize ₹${f("bounty").replace(/^₹\s*/, "")}` : ""}` : v.badge ?? "") } },
  internship_opening: { avatar: "bg-[#1E1B4B] text-white", square: true, button: "saffron", pill: { tone: "red", icon: "timer", text: (_f, v) => (v.deadline ? `Apply by ${v.deadline.value}` : v.badge ? `Work mode: ${v.badge}` : "") } },
  job_opening: { avatar: "bg-primary text-white", square: true, button: "primary", pill: { tone: "green", text: (f, v) => (f("salary") ? `Salary: ${f("salary")}` : v.badge ?? "") } },
  freelance_gig: { avatar: "bg-[#dce9ff] text-primary", square: true, button: "primary", pill: { tone: "blue", icon: "coins", text: (f, v) => (f("budget") ? `Budget: ${f("budget")}` : v.badge ?? "") } },
  mentor_opportunity: { avatar: "bg-[#128807] text-white", square: false, button: "green", pill: { tone: "green", icon: "heart", text: (_f, v) => (v.badge ? `Mentoring: ${v.badge}` : "") } },
  hackathon: { avatar: "bg-gradient-to-r from-[#1E1B4B] to-primary text-white", square: true, button: "primary", pill: { tone: "blue", text: (f, v) => (f("prize") ? `Prize pool: ${f("prize")}` : v.badge ? `Format: ${v.badge}` : "") } },
  challenge_competition: { avatar: "bg-[#0F172A] text-[#FF9933]", square: true, button: "saffron", pill: { tone: "amber", text: (f, v) => (f("reward") ? `Reward: ${f("reward")}` : v.badge ?? "") } },
  funding_opportunity: { avatar: "bg-[#128807] text-white", square: true, button: "primary", pill: { tone: "green", text: (f, v) => [f("fundingType"), f("grantSize")].filter(Boolean).join(" • ") || (v.badge ?? "") } },
  lab_resource: { avatar: "bg-primary text-white", square: false, button: "primary", pill: { tone: "blue", icon: "event", text: (_f, v) => (v.badge ? `Booking: ${v.badge}` : "") } },
};

export const FALLBACK_LOOK: Look = { avatar: "bg-primary text-white", square: false, button: "primary", pill: { tone: "blue", text: (_f, v) => v.badge ?? "" } };

const SECONDS = { m: 60, h: 3600, d: 86400 } as const;

export function timeAgo(iso: string, now: Date = new Date()): string {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return "";
  const seconds = Math.max(0, Math.floor((now.getTime() - then) / 1000));
  if (seconds < SECONDS.m) return "just now";
  if (seconds < SECONDS.h) return `${Math.floor(seconds / SECONDS.m)}m ago`;
  if (seconds < SECONDS.d) return `${Math.floor(seconds / SECONDS.h)}h ago`;
  if (seconds < SECONDS.d * 7) return `${Math.floor(seconds / SECONDS.d)}d ago`;
  return formatDate(iso);
}

function Dot() {
  return <span aria-hidden="true" className="h-1 w-1 shrink-0 rounded-full bg-[#777587]" />;
}

/** A fact's value; a map location is a link to it. */
function FactValue({ item }: { item: CardFact }) {
  return item.href ? (
    <a href={item.href} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary hover:underline">
      {item.value}
    </a>
  ) : (
    <>{item.value}</>
  );
}

function Inline({ items }: { items: CardFact[] }) {
  return (
    <>
      {items.map((item, index) => (
        <span key={item.key} className="flex items-center gap-x-2">
          {index > 0 ? <Dot /> : null}
          <span className="text-muted">
            {item.label ? <strong className="font-semibold text-ink">{item.label}: </strong> : null}
            <FactValue item={item} />
          </span>
        </span>
      ))}
    </>
  );
}

/**
 * The post's text, read in place: three lines, then "Read more" to open the
 * rest right in the feed and "Show less" to fold it again, the way social
 * feeds do. The feed sends the first 280 characters; when the server cut the
 * text (`truncated`), "Read more" loads the full text once. A short text that
 * still runs past three lines expands without a request.
 */
function PostText({ postId, excerpt, truncated }: { postId: string; excerpt: string; truncated: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const [full, setFull] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [clamped, setClamped] = useState(false);
  const ref = useRef<HTMLParagraphElement>(null);
  const id = useId();
  // Folded: one paragraph, newlines read as spaces. Opened: the text as written.
  const folded = excerpt.replace(/\s*\n+\s*/g, " ").trim();

  // Does the folded text actually run past three lines? Measured, and again when the card resizes.
  useEffect(() => {
    const el = ref.current;
    if (!el || expanded) return;
    const check = () => setClamped(el.scrollHeight > el.clientHeight + 1);
    check();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(check);
    observer?.observe(el);
    return () => observer?.disconnect();
  }, [folded, expanded]);

  async function readMore() {
    if (truncated && full === null) {
      setLoading(true);
      setError(false);
      try {
        const detail = await fetchPostDetail(postId);
        if (detail.status !== "ready") throw new Error(detail.status);
        setFull(detail.post.body ?? excerpt);
      } catch {
        setError(true);
        return;
      } finally {
        setLoading(false);
      }
    }
    setExpanded(true);
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <p
        ref={ref}
        id={id}
        className={`break-words whitespace-pre-line text-[15px] leading-relaxed text-[#464555] ${expanded ? "" : "line-clamp-3"}`}
      >
        {expanded ? full ?? excerpt : folded}
      </p>
      {truncated || clamped || expanded ? (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={id}
          disabled={loading}
          onClick={() => (expanded ? setExpanded(false) : void readMore())}
          className="cursor-pointer text-[13px] font-semibold text-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-60 touch:inline-flex touch:min-h-11 touch:items-center"
        >
          {loading ? "Loading…" : expanded ? "Show less" : "Read more"}
        </button>
      ) : null}
      {error ? (
        <p role="alert" className="text-[13px] font-medium text-rose-700">
          The full text could not be loaded. Try again.
        </p>
      ) : null}
    </div>
  );
}

export default function PostCard({
  post,
  onDelete,
  viewerName,
}: {
  post: FeedPost;
  /** The feed's optimistic delete (removes the card, puts it back on failure). */
  onDelete?: (postId: string) => Promise<void>;
  /** The signed-in person's name, so Team Live Chat can admit the tagged team members too. */
  viewerName?: string;
}) {
  const typeName = postTypeLabel(post.postType) ?? post.postType;
  const look = LOOKS[post.postType] ?? FALLBACK_LOOK;
  const view = cardView(post.postType, post.details);
  // The public patent record of a patented post: a short line under the
  // description that opens on request. The technical body and files stay
  // behind the NDA gate; the register details are public.
  const patentRecord = patentDetailsOf(post.details);
  const [patentOpen, setPatentOpen] = useState(false);
  const patentSummary = [post.details["patentNumber"], post.details["patentApplicationStatus"]]
    .filter((part) => typeof part === "string" && part.trim() !== "")
    .join(" · ");
  // The left profile drawer: the author block opens the author's full
  // profile, the "Team Project" badge the team (one member goes straight to
  // that profile, several show the list). It closes on its ✕, a click
  // outside or Esc.
  const [drawer, setDrawer] = useState<null | "author" | "team" | "member">(null);
  // The comment count, kept here so a review posted from the card's tab moves
  // the count in the footer too. It follows the post again when the feed reloads.
  const [commentCount, setCommentCount] = useState(post.stats.comments);
  useEffect(() => setCommentCount(post.stats.comments), [post.stats.comments]);
  // The Like button's own state: it moves on the click, the server's fresh
  // counts correct it, and a failed call puts the old state back. It follows
  // the post again when the feed reloads.
  const [likeState, setLikeState] = useState({ liked: post.stats.liked, likes: post.stats.likes });
  useEffect(
    () => setLikeState({ liked: post.stats.liked, likes: post.stats.likes }),
    [post.stats.liked, post.stats.likes],
  );
  const [likeBusy, setLikeBusy] = useState(false);
  const [likeError, setLikeError] = useState(false);
  const PillIcon = look.pill.icon ? PILL_ICON[look.pill.icon] : null;
  const f = (key: string) => fieldText(post.postType, post.details, key);
  const team = teamMembersOf(post.details);
  // A paper lists co-authors, a project lists its team: same drawer, honest label.
  const teamLabel = post.postType === "research_paper" ? "Co-authors" : "Team Project";
  // The prototype's mentor pill: the same field the info strip used to lead
  // with, so the strip drops it again below when the pill shows it.
  const mentorText = (f("mentor") || f("guide")).trim();
  const mentorLabel = f("mentor") ? "Mentor" : "Guide";
  const showMentorRow = mentorText !== "" || team.length > 0;
  const tags = feedTags(post);
  const when = timeAgo(post.publishedAt);
  const accountLine = post.accountType.charAt(0).toUpperCase() + post.accountType.slice(1);
  const pillText = look.pill.text(f, view).trim();
  const excerpt = (post.excerpt ?? "").trim();
  // The feed cuts long text at 280 characters and ends it with "…".
  const truncated = excerpt.endsWith("…");
  // The footer's plain-text engagement counts; the Like button below moves
  // the first number.
  const summary = [
    likeState.likes > 0 ? `${likeState.likes} ${likeState.likes === 1 ? "like" : "likes"}` : "",
    commentCount > 0 ? `${commentCount} ${commentCount === 1 ? "review" : "reviews"}` : "",
    post.stats.reshares > 0 ? `${post.stats.reshares} ${post.stats.reshares === 1 ? "reshare" : "reshares"}` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  // Like / unlike: the button moves at once, the server's own answer wins,
  // and a failed call puts the previous state back and says so.
  const toggleLike = async () => {
    if (likeBusy) return;
    const before = likeState;
    const on = !before.liked;
    setLikeBusy(true);
    setLikeError(false);
    setLikeState({ liked: on, likes: Math.max(0, before.likes + (on ? 1 : -1)) });
    try {
      const fresh = await setLike(post.id, on);
      setLikeState({ liked: fresh.liked, likes: fresh.likes });
    } catch {
      setLikeState(before);
      setLikeError(true);
    } finally {
      setLikeBusy(false);
    }
  };

  const notShown = (s: CardFact) => s.value !== view.sub && s.key !== view.lead?.key;
  const badgeFact: CardFact[] =
    view.badge && !pillText.toLowerCase().includes(view.badge.toLowerCase()) ? [{ key: "__badge", label: "", value: view.badge }] : [];
  const all = [...badgeFact, ...view.stats, ...view.facts].filter(notShown);
  const items = all.slice(0, 5);
  const isThesis = post.postType === "thesis";
  const showTiles = view.layout === "tiles" || post.postType === "pg_project" || view.layout === "stepper";
  // When the mentor pill already prints the lead, the strip keeps only the
  // rest - the name is never written twice on one card.
  const leadOnThePill =
    mentorText !== "" && (view.lead?.key === "mentor" || view.lead?.key === "guide");
  const topStrip =
    view.layout === "project"
      ? [...(view.lead && !leadOnThePill ? [view.lead] : []), ...(isThesis ? [] : items.slice(0, 2))]
      : [];
  const tiles = view.stats.filter((s) => notShown(s) && !topStrip.some((t) => t.key === s.key)).slice(0, 3);
  const stripButton = view.layout === "strip" || view.layout === "footer";
  const stripFacts: CardFact[] = items.map((item) =>
    item.key === "__badge" ? { ...item, label: view.badgeLabel ?? "Status" } : item,
  );
  // Whatever the layout printed above (tiles, strips, the mentor line or the
  // stepper's inline notes), the remaining fields still belong on the card.
  const printedKeys = new Set<string>([
    ...(view.layout === "project" ? topStrip.map((i) => i.key) : []),
    ...(showTiles ? tiles.map((i) => i.key) : []),
    ...(isThesis ? items.map((i) => i.key) : []),
    ...(stripButton ? stripFacts.map((i) => i.key) : []),
    ...(view.layout === "stepper" ? ["incubator", "location"] : []),
  ]);
  const remainingFacts = view.facts.filter((item) => !printedKeys.has(item.key));

  const button = view.cta ? (
    <a
      href={view.cta.href}
      target="_blank"
      rel="noopener noreferrer"
      className={`relative z-10 inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${BUTTON[look.button]}`}
    >
      {view.cta.label}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  ) : null;

  const deadline = view.deadline ? (
    <span className={`text-[13px] ${view.deadline.past ? "font-semibold text-[#ba1a1a]" : "text-muted"}`}>
      {view.deadline.label}
      {view.deadline.past ? " (closed)" : ""}: {view.deadline.value}
    </span>
  ) : null;

  const avatarShape = look.square ? "rounded-xl" : "rounded-full";
  // Two different facts, never conflated:
  //   isVerified     - the author has the tick: for a person, a proved work or
  //                    institution email; for an organisation/institution,
  //                    the platform verified that body
  //   entityVerified - a verified organisation/institution, which also drives
  //                    the "Domain verified" badge and the pill's second home
  //                    in the chips row when the badge took the top-right slot
  // An unverified organisation is still an organisation, but it gets no tick.
  const isVerified = post.author.verified;
  const entityVerified = isVerified && post.accountType !== "individual";
  // The body's own picture: a logo for an entity, a person's avatar otherwise.
  const authorPicture = post.author.logoUrl ?? post.author.avatarUrl;
  // An institution's official communication: a violet edge and a labelled strip.
  const isAnnouncement = post.postType === "announcement";

  return (
    <article
      data-testid="feed-post"
      data-announcement={isAnnouncement ? "true" : undefined}
      className={`relative flex flex-col overflow-hidden rounded-2xl border border-line-strong bg-white shadow-card ${isAnnouncement ? "border-l-4 border-l-violet-500" : ""} transition hover:border-[#b8b3ff] hover:shadow-[0_4px_20px_rgba(53,37,205,0.10)] focus-within:ring-2 focus-within:ring-primary/25`}
    >
      {isAnnouncement || post.audience === "institution" ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-violet-50 px-5 py-1.5 text-xs font-bold uppercase tracking-wide text-violet-800 sm:px-6">
          {isAnnouncement ? (
            <span className="inline-flex items-center gap-1.5">
              <Megaphone className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
              Announcement
            </span>
          ) : null}
          {post.audience === "institution" ? (
            // Only this institution's people can see it; the badge says so to them.
            <span className="inline-flex items-center gap-1.5" data-testid="institution-only">
              <Lock className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
              Institution-only
            </span>
          ) : null}
        </div>
      ) : null}
      <div className="flex flex-col gap-3.5 p-5 sm:p-6">
        {/* Header: Author info, verified status & Domain/Status badges */}
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          {/* The author block opens the left Author & team panel (as on the prototype). */}
          <div className="relative z-10 -m-1 flex min-w-0 items-center gap-3 rounded-xl p-1 text-left transition-colors hover:bg-[#F8FAFC]">
  <button
    type="button"
    onClick={() => setDrawer("author")}
    aria-label={`About ${post.author.displayName}`}
    className="flex shrink-0 cursor-pointer items-center rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
  >
    {authorPicture ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img loading="lazy" decoding="async" src={authorPicture} alt="" className={`h-11 w-11 shrink-0 object-cover ${avatarShape}`} />
            ) : (
              <span
                aria-hidden="true"
                className={`font-heading flex h-11 w-11 shrink-0 items-center justify-center text-sm font-bold ${avatarShape} ${look.avatar}`}
              >
                {initialsOf(post.author.displayName)}
              </span>
            )}
  </button>
  <div className="flex min-w-0 flex-col">
              <div className="flex flex-wrap items-center gap-1.5">
                {/* The name opens the LEFT profile drawer, like the picture
                    next to it: the profile is shown beside the feed, not in
                    the middle of it. */}
                <button
                  type="button"
                  onClick={() => setDrawer("author")}
                  className="font-heading cursor-pointer break-words text-left text-[16px] font-bold leading-tight text-ink transition-colors hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:text-[17px]"
                >
                  {post.author.displayName}
                </button>
                {isVerified ? (
                  <VerifiedTick size="md" title={entityVerified ? "Verified organisation" : "Verified work email"} />
                ) : null}
              </div>
              <span className="flex min-w-0 items-center text-xs text-muted">
                <span className="truncate">{view.sub ?? accountLine}</span>
                {when ? (
                  <span className="shrink-0">
                    <span aria-hidden="true">{"\u00a0• "}</span>
                    <time dateTime={post.publishedAt}>{when}</time>
                  </span>
                ) : null}
              </span>
            </div>
</div>

          {/* Top right, in this order: connection/action, the apply-by date
              badge, then this post's own "..." menu (Edit/Delete). On phones
              they stack to the right under the author line. */}
          <div className="relative z-10 flex min-w-0 max-w-full flex-col items-end gap-2 self-end text-right sm:flex-row sm:items-center sm:self-auto sm:text-left">
            {post.accountType === 'organization' && !post.mine ? <FollowButton postId={post.id} size="sm" /> : null}
            {post.accountType !== 'organization' && !post.mine && post.author.profile?.id ? (
              <ConnectButton
                userId={post.author.profile.id}
                name={post.author.displayName}
                size="sm"
                removeOnClick
                connectedAction={
                  <MessageButton
                    userId={post.author.profile.id}
                    name={post.author.displayName}
                    contextPostId={post.id}
                    contextLabel={[typeName, post.title?.trim() || post.excerpt?.trim()].filter(Boolean).join(' · ')}
                    iconOnly
                  />
                }
              />
            ) : null}
            {entityVerified ? (
              <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-[#ECFDF5] px-2.5 py-1 text-xs font-semibold text-[#128807]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#128807]" />
                Domain verified
              </span>
            ) : f("ipProtection") ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ECFDF5] px-2.5 py-1 text-xs font-semibold text-[#128807]">
                <Lock className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                IP: {f("ipProtection")}
              </span>
            ) : pillText ? (
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs ${TONE[look.pill.tone]} ${
                  look.pill.mono ? "tabular-nums font-semibold uppercase" : "font-semibold"
                }`}
              >
                {PillIcon ? <PillIcon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" /> : null}
                <span>{pillText}</span>
              </span>
            ) : null}
            {post.mine ? (
              <PostOptionsMenu postId={post.id} postTitle={post.title ?? typeName} onDelete={onDelete} />
            ) : null}
          </div>
        </div>

        {/* Mentor and team, as on the prototype: the mentor pill on the left
            and the "Team Project" badge on the right top of the card body -
            the badge opens the team side of the left profile drawer. */}
        {showMentorRow ? (
          <div className="relative z-10 flex flex-wrap items-center gap-2">
            {mentorText ? (
              <span className="inline-flex min-w-0 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-xs font-medium leading-snug text-muted">
                <Glyph d={PATH.userTie} className="h-3.5 w-3.5 shrink-0 text-primary" />
                <span className="min-w-0 break-words">
                  <strong className="font-bold text-ink">{mentorLabel}: </strong>
                  {mentorText}
                </span>
              </span>
            ) : null}
            {team.length > 0 ? (
              <button
                type="button"
                onClick={() => setDrawer(team.length > 1 ? "team" : "member")}
                className="ml-auto inline-flex min-w-0 max-w-full cursor-pointer items-start gap-1.5 rounded-lg border border-[#C7D2FE] bg-[#EEF2FF]/70 px-3 py-1.5 text-left text-xs font-semibold leading-snug text-primary transition hover:bg-[#EEF2FF] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <Glyph d={PATH.users} className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span className="min-w-0 break-words">
                  <strong className="font-bold">{teamLabel}: </strong>
                  {team.map((member) => member.name).join(", ")}
                </span>
              </button>
            ) : null}
          </div>
        ) : null}

        {/* Chips row: post category / type and status */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-[#EEF2FF] text-primary border border-[#C7D2FE] px-2.5 py-0.5 text-xs font-semibold">
            {typeName}
          </span>
          {pillText && entityVerified ? (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs ${TONE[look.pill.tone]} ${
                look.pill.mono ? "tabular-nums font-semibold" : "font-semibold"
              }`}
            >
              {PillIcon ? <PillIcon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" /> : null}
              <span>{pillText}</span>
            </span>
          ) : null}
        </div>

        {/* Info strip under header (academic & project posts) */}
        {topStrip.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#E2E8F0]/80 bg-[#F8FAFC] px-3 py-2 text-xs font-medium text-muted">
            <svg
              viewBox="0 0 24 24"
              className="h-4 w-4 shrink-0 text-primary"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
              <path d="M6 12v5c3 3 9 3 12 0v-5" />
            </svg>
            <Inline items={topStrip} />
          </div>
        ) : null}

        {/* Title and Excerpt */}
        <div className="flex flex-col gap-2">
          <h3 className="font-heading break-words text-xl sm:text-[22px] font-bold leading-snug tracking-tight text-ink">
            {/* The post reads in place on the feed; the title is a plain link to the post's own
                page (attachments, document access) - no popup, and the rest of the card is not a link. */}
            <Link
              href={`/post/${post.id}`}
              className="transition-colors hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              {post.title ?? "Open post"}
            </Link>
          </h3>
          {excerpt ? <PostText postId={post.id} excerpt={excerpt} truncated={truncated} /> : null}
        </div>

        {/* Patent record - one small, folded line below the description; the
            five register details open on request. Public by definition; the
            technical body and the files stay behind the NDA gate. */}
        {patentRecord.length > 0 ? (
          <section aria-label="Patent record" className="w-full">
            <button
              type="button"
              aria-expanded={patentOpen}
              onClick={() => setPatentOpen((open) => !open)}
              className="inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded text-xs leading-4 text-muted transition-colors hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <Glyph d={PATH.shield} className="h-3.5 w-3.5 shrink-0 text-rose-600/80" />
              <span className="shrink-0 font-semibold text-ink/80">Patent record</span>
              {patentOpen || patentSummary === "" ? null : (
                <span className="min-w-0 truncate">{patentSummary}</span>
              )}
              <ChevronDown
                className={`h-3.5 w-3.5 shrink-0 transition-transform ${patentOpen ? "rotate-180" : ""}`}
                strokeWidth={2}
                aria-hidden="true"
              />
            </button>
            {patentOpen ? (
              <div className="mt-1.5 space-y-1.5 border-l-2 border-[#E2E8F0] pl-2.5">
              <dl className="grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2">
                {patentRecord.map((item) => (
                  <div key={item.label} className="flex min-w-0 flex-col">
                    <dt className="text-[10px] uppercase tracking-wide text-muted">{item.label}</dt>
                    <dd className="break-words text-xs font-medium leading-4 text-ink">{item.value}</dd>
                  </div>
                ))}
              </dl>
              <p className="text-[11px] leading-4 text-muted">{IP_INDEPENDENCE_NOTICE}</p>
              </div>
            ) : null}
          </section>
        ) : null}

        {/* Pictures straight in the post, below its text and never cropped;
            documents are counted here and listed in Code & Document Hub.
            See PostMedia. */}
        <PostMedia post={post} />

        {/* Stage stepper */}
        {view.layout === "stepper" && view.steps ? (
          <div className="flex flex-col justify-between gap-3 rounded-xl border border-[#E2E8F0]/80 bg-[#F8FAFC] p-3 md:flex-row md:items-center">
            <ol aria-label="Stage" className="flex flex-wrap items-center gap-2 text-xs font-medium">
              {view.steps.options.map((name, index) => {
                const now = index === view.steps!.current;
                return (
                  <li key={name} className="flex items-center gap-2" aria-current={now ? "step" : undefined}>
                    {index > 0 ? <ArrowRight className="h-3.5 w-3.5 text-muted" strokeWidth={1.9} aria-hidden="true" /> : null}
                    {now ? (
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-semibold text-white ${
                          post.postType === "startup_idea" || post.postType === "startup_venture" ? "bg-[#924f00]" : "bg-primary"
                        }`}
                      >
                        {name}
                      </span>
                    ) : (
                      <span className="text-muted">{name}</span>
                    )}
                  </li>
                );
              })}
            </ol>
            {f("incubator") || f("location") ? (
              <span className="text-xs text-muted">
                {f("incubator") ? (
                  <>
                    Incubated at <strong className="text-ink">{f("incubator")}</strong>
                  </>
                ) : (
                  f("location")
                )}
              </span>
            ) : null}
          </div>
        ) : null}

        {/* 3-Column Highlight KPI Box (Internships, Openings, Opportunities) */}
        {showTiles && tiles.length > 0 ? (
          <dl className={`grid grid-cols-1 gap-2 rounded-xl border border-[#E2E8F0]/80 bg-[#F8FAFC] p-3.5 ${tiles.length > 1 ? "sm:grid-cols-3" : ""}`}>
            {tiles.map((tile, index) => (
              <div
                key={tile.key}
                className={`flex min-w-0 flex-col ${
                  index > 0 ? "border-t border-[#E2E8F0] pt-2 sm:border-l sm:border-t-0 sm:pt-0 sm:pl-3" : ""
                }`}
              >
                <dt className="text-xs font-medium text-muted">{tile.label}</dt>
                <dd
                  className={`font-heading mt-0.5 break-words text-xl font-bold leading-7 ${
                    index === 0 && /^[₹\d]/.test(tile.value) ? "text-[#128807]" : "text-ink"
                  }`}
                >
                  {tile.value}
                </dd>
              </div>
            ))}
          </dl>
        ) : null}

        {/* Check list (thesis) */}
        {isThesis && items.length > 0 ? (
          <ul className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-[#E2E8F0]/80 bg-[#F8FAFC] p-3 text-xs font-medium">
            {items.map((item) => (
              <li key={item.key} className="flex items-center gap-2 text-ink">
                <CircleCheck className="h-[18px] w-[18px] shrink-0 text-[#128807]" strokeWidth={1.9} aria-hidden="true" />
                <span>
                  {item.label}: <FactValue item={item} />
                </span>
              </li>
            ))}
          </ul>
        ) : null}

        {/* Fact grid & Action (Hackathon, Job, Problem statement, Funding) */}
        {stripButton && (stripFacts.length > 0 || deadline || button) ? (
          <div className="rounded-xl border border-[#E2E8F0]/80 bg-[#F8FAFC] p-4">
            {stripFacts.length > 0 || view.deadline ? (
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
                {stripFacts.map((item) => (
                  <div key={item.key} className="min-w-0">
                    <dt className="text-xs font-semibold uppercase tracking-wider text-muted">{item.label}</dt>
                    <dd className="mt-0.5 break-words text-[13px] font-semibold leading-5 text-ink"><FactValue item={item} /></dd>
                  </div>
                ))}
                {view.deadline ? (
                  <div className="min-w-0">
                    <dt className="text-xs font-semibold uppercase tracking-wider text-muted">{view.deadline.label}</dt>
                    <dd className={`mt-0.5 text-[13px] font-semibold leading-5 ${view.deadline.past ? "text-[#ba1a1a]" : "text-ink"}`}>
                      {view.deadline.value}
                      {view.deadline.past ? " (closed)" : ""}
                    </dd>
                  </div>
                ) : null}
              </dl>
            ) : null}
            {button ? (
              <div className={`flex justify-end ${stripFacts.length > 0 || view.deadline ? "mt-4 border-t border-[#E2E8F0] pt-3" : ""}`}>
                {button}
              </div>
            ) : null}
          </div>
        ) : null}

        {/* The rest of what the author filled in (technical constraints,
            evaluation criteria, required skills, ...): every post type shows
            its own relevant fields here, whatever its card layout. */}
        {remainingFacts.length > 0 ? (
          <dl className="grid grid-cols-1 gap-x-4 gap-y-2 rounded-xl border border-[#E2E8F0]/80 bg-[#F8FAFC] p-4 sm:grid-cols-2">
            {remainingFacts.map((item) => (
              <div key={item.key} className="min-w-0">
                <dt className="text-xs font-semibold uppercase tracking-wider text-muted">{item.label}</dt>
                <dd className="mt-0.5 break-words whitespace-pre-line text-[13px] leading-5 text-ink"><FactValue item={item} /></dd>
              </div>
            ))}
          </dl>
        ) : null}

        {/* Tags; the author's own post carries its options menu in the header. */}
        {tags.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            {tags.length > 0 ? (
              <ul aria-label="Tags" className="flex flex-wrap items-center gap-1.5">
                {tags.map((t) => (
                  <li
                    key={t}
                    className="rounded-full bg-[#EEF2FF] text-primary border border-[#E0E7FF] px-2.5 py-0.5 text-xs font-semibold transition hover:bg-[#E0E7FF]"
                  >
                    #{t}
                  </li>
                ))}
              </ul>
            ) : (
              <span aria-hidden="true" className="min-w-0" />
            )}
          </div>
        ) : null}

        {/* Footer for non-strip layouts */}
        {!stripButton && (button || deadline) ? (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-xs">
              {deadline}
            </div>
            {button}
          </div>
        ) : null}

        {/* The five-tab workspace: Public Reviews, Team Live Chat, Research
            Blogs, Code & Document Hub, Share & Promote - the prototype's
            order and labels, defaulting to Public Reviews. It sits above the
            title's stretched link (relative z-10 inside PostCardTabs), so a
            tab click switches the panel and never opens the post. */}
        <PostCardTabs post={post} viewerName={viewerName} commentCount={commentCount} onCommentAdded={() => setCommentCount((n) => n + 1)} />
      </div>

      {/* The Like button (like/unlike through the existing endpoint), the
          counts as plain text and the Connect CTA. The legacy action
          buttons - Endorse, Discuss, Reshare and Share - stay off the feed
          card. The button sits above the title's stretched link (relative
          z-10), so liking never opens the post. */}
      <div className="flex items-center justify-between gap-3 border-t border-[#F1F5F9] px-5 py-2.5 sm:px-6">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <button
            type="button"
            onClick={() => void toggleLike()}
            aria-pressed={likeState.liked}
            aria-label={likeState.liked ? `Liked, ${likeState.likes}` : `Like, ${likeState.likes}`}
            disabled={likeBusy}
            className={`relative z-10 inline-flex min-h-[32px] shrink-0 cursor-pointer touch:min-h-11 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60 ${
              likeState.liked
                ? "bg-[#fff1f2] text-[#e11d48] hover:bg-[#ffe4e6]"
                : "text-[#565e74] hover:bg-[#e5eeff] hover:text-[#0b1c30]"
            }`}
          >
            <Heart className="h-4 w-4" strokeWidth={1.9} fill={likeState.liked ? "currentColor" : "none"} aria-hidden="true" />
            {likeState.liked ? "Liked" : "Like"}
          </button>
          <span className="min-w-0 truncate text-xs text-[#565e74]">{summary}</span>
          {likeError ? (
            <span role="status" className="shrink-0 text-xs font-medium text-[#b42318]">
              That did not go through. Try again.
            </span>
          ) : null}
        </div>
      </div>

      {/* The left slide-over: the ONE profile drawer (the same one the
          header's "My Profile" opens). Clicking the author shows their
          public details in that panel - the Resume copilot and the
          Activity log are the owner's private cards there. Only the
          team-related screens (the team list / one member) keep their own
          drawer, because those flows are not profiles of a person.
          Portalled to <body> so the card's overflow-hidden, rounded corners
          and stacking can never clip it; it only opens after a click, so
          `document` always exists. */}
      {drawer && typeof document !== "undefined"
        ? drawer === "author"
          ? createPortal(
              // My own post's author: the real "My Profile" panel (editor,
              // resume, activity). Anyone else's: the public-details view —
              // same panel, no editing, no resume, no activity log.
              post.mine === true ? (
                <ProfileDrawer onClose={() => setDrawer(null)} />
              ) : (
                <ProfileDrawer
                  user={{
                    id: post.author.profile?.id ?? "",
                    name: post.author.displayName,
                    username: post.author.profile?.username ?? null,
                    avatarUrl: post.author.avatarUrl,
                    bio: post.author.profile?.bio ?? null,
                    location: post.author.profile?.location ?? null,
                    skills: post.author.profile?.skills ?? [],
                    portfolioUrl: post.author.profile?.portfolioUrl ?? null,
                    socialLinks: post.author.profile?.socialLinks ?? {},
                    roles: post.author.profile?.roles ?? [],
                    institution: post.author.profile?.institution ?? null,
                    verified: post.author.profile?.verified === true,
                    education: post.author.profile?.education ?? [],
                    experience: post.author.profile?.experience ?? [],
                    certifications: post.author.profile?.certifications ?? [],
                  }}
                  connectable={post.accountType === "individual"}
                  onClose={() => setDrawer(null)}
                />
              ),
              document.body,
            )
          : createPortal(
              <PostAuthorsDrawer post={post} look={look} initial={drawer} onClose={() => setDrawer(null)} />,
              document.body,
            )
        : null}
    </article>
  );
}
