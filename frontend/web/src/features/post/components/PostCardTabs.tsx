"use client";

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import { addComment, applyWithDetails, fetchComments, type PostComment } from "@/features/feed/api/engagement";
import { signNda } from "@/features/post/api/nda";
import ReplyThread from "../../feed/components/ReplyThread";
import type { FeedPost } from "@/features/feed/api/feed";
import { teamMembersOf } from "@/features/post/post-schema";
import { tabsFor } from "@/features/post/workspace";

import AttachmentList from "./AttachmentList";
import CodeDocumentHub from "./CodeDocumentHub";
import UserLink from "../../profile/components/UserLink";

/**
 * The five-tab project workspace under a feed card, laid out like the
 * prototype's "PROJECT MULTI-TAB PORTAL WORKSPACE" (home.html,
 * renderDesktopSocialFeed): a slate box, the tab strip with an underlined
 * active tab, and exactly one panel below it.
 *
 *   💬 Public Reviews        everyone reads and sends observations
 *   🔒 Team Live Chat        author + tagged team only; a locked notice otherwise
 *   📝 Research Blogs        blog / notes links from the post, team can log milestones
 *   📁 Code & Document Hub   research PDF, GitHub / Drive and demo video, locked
 *                            behind an NDA for patented / ready-for-patent work
 *   📣 Share & Promote       a ready post draft, copy button and share links
 *   💼 Apply                 job/internship openings only: name, qualification,
 *                            experience and message, sent to the post's author
 *
 * The whole block sits above the card's stretched title link (relative z-10)
 * and stops click propagation, so using a tab never opens the post.
 *
 * Public Reviews are the post's real comments: sending one saves it on the
 * server (the post's author is notified) and "Show comments" reads them back.
 * Chat lines and milestones typed here are kept in this card's state only —
 * there are no workspace endpoints for them yet. Each panel's draft text is
 * kept while switching tabs.
 */

type TabKey = "reviews" | "chat" | "blogs" | "hub" | "promote" | "apply";

const TABS: readonly { key: TabKey; icon: string; label: string }[] = [
  { key: "reviews", icon: "💬", label: "Public Reviews" },
  { key: "chat", icon: "🔒", label: "Team Live Chat" },
  { key: "blogs", icon: "📝", label: "Research Blogs" },
  { key: "hub", icon: "📁", label: "Code & Document Hub" },
  { key: "promote", icon: "📣", label: "Share & Promote" },
  { key: "apply", icon: "💼", label: "Apply" },
];

interface Line {
  id: number;
  who: string;
  text: string;
}

interface Milestone {
  id: number;
  title: string;
  date: string;
  text: string;
}

interface LinkItem {
  key: string;
  label: string;
  href: string;
}

/* ------------------------------------------------------------- links */

const isHttp = (v: unknown): v is string => typeof v === "string" && /^https?:\/\/\S+$/i.test(v.trim());

/** Links the card already turns into its own button (Register, Apply…). */
const CTA_KEY = /register|apply|ctalink|booking/i;
const BLOG_KEY = /blog|notes?|milestone|update|journal|medium|substack/i;

const LABELS: Record<string, string> = {
  github: "GitHub repository",
  githubUrl: "GitHub repository",
  repo: "Code repository",
  repoUrl: "Code repository",
  drive: "Google Drive",
  driveUrl: "Google Drive",
  archive: "Archive",
  paper: "Paper",
  paperUrl: "Paper",
  doi: "DOI",
  demo: "Demo",
  demoUrl: "Demo",
  video: "Video",
  videoUrl: "Video",
  portfolioUrl: "Portfolio",
};

function labelFor(key: string): string {
  if (LABELS[key]) return LABELS[key];
  const words = key
    .replace(/(Url|Link)$/i, "")
    .replace(/[_-]+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "Link";
}

function postLinks(post: FeedPost): LinkItem[] {
  const details = (post.details ?? {}) as Record<string, unknown>;
  return Object.entries(details)
    .filter(([key, value]) => isHttp(value) && !CTA_KEY.test(key))
    .map(([key, value]) => ({ key, label: labelFor(key), href: (value as string).trim() }));
}

function hostOf(href: string): string {
  try {
    return new URL(href).host.replace(/^www\./, "");
  } catch {
    return href;
  }
}

/* ------------------------------------------------------- shared bits */

const inputCls =
  "w-full rounded-lg border border-[#E2E8F0] bg-white p-2 text-xs text-ink placeholder:text-[#777587] focus:border-[#4f46e5] focus:outline-none focus:ring-2 focus:ring-[#4f46e5]/20";
const sendCls =
  "inline-flex shrink-0 cursor-pointer items-center justify-center rounded-lg bg-[#4f46e5] px-4 py-2 text-xs font-bold text-white shadow transition-colors hover:bg-[#4338CA] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50";
const sectionLabel = "block text-[11px] font-bold uppercase tracking-widest text-[#777587]";

function SendIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z" />
    </svg>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-dashed border-line-strong bg-white px-3 py-2.5 text-xs text-muted">{children}</p>;
}

/** One-line composer: the input and its send button; Enter sends. */
function Composer({
  label,
  placeholder,
  value,
  onChange,
  onSend,
  sendLabel,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  sendLabel: string;
}) {
  return (
    <div className="flex gap-2">
      <input
        type="text"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        maxLength={1000}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            onSend();
          }
        }}
        className={inputCls}
      />
      <button type="button" aria-label={sendLabel} onClick={onSend} disabled={value.trim() === ""} className={sendCls}>
        <SendIcon />
      </button>
    </div>
  );
}

/* ------------------------------------------------------------ the tabs */

export default function PostCardTabs({
  post,
  viewerName,
  commentCount,
  onCommentAdded,
}: {
  post: FeedPost;
  viewerName?: string;
  /** The card's live comment count; falls back to the post's own. */
  commentCount?: number;
  /** Called once a review has been saved, so the card can raise its count. */
  onCommentAdded?: () => void;
}) {
  const comments = commentCount ?? post.stats.comments;
  // Team Live Chat, Research Blogs and Code & Document Hub only on project,
  // research and startup posts; job and internship openings also get Apply —
  // unless the author supplied an application link/email, which is the single
  // apply path for that opening. Nobody applies to their own post.
  const hasExternalApply =
    (post.postType === "job_opening" || post.postType === "internship_opening") &&
    Boolean(post.details?.applyLink?.trim());
  const tabs = tabsFor(post.postType, TABS).filter(
    (tab) => tab.key !== "apply" || (post.mine !== true && !hasExternalApply),
  );
  const baseId = useId();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [active, setActive] = useState<TabKey>("reviews");
  const nextId = useRef(1);

  // Each panel keeps its own lines and its own half-typed text.
  const [reviews, setReviews] = useState<PostComment[]>([]);
  const [reviewsLoaded, setReviewsLoaded] = useState(false);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewDraft, setReviewDraft] = useState("");
  const [chat, setChat] = useState<Line[]>([]);
  const [chatDraft, setChatDraft] = useState("");
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [msTitle, setMsTitle] = useState("");
  const [msDate, setMsDate] = useState("");
  const [msText, setMsText] = useState("");
  const [msError, setMsError] = useState<string | null>(null);
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");
  // Apply tab: the applicant's details, kept while switching tabs.
  const [applyName, setApplyName] = useState("");
  const [applyQualification, setApplyQualification] = useState("");
  const [applyExperience, setApplyExperience] = useState("");
  const [applyMessage, setApplyMessage] = useState("");
  const [applyBusy, setApplyBusy] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [applySent, setApplySent] = useState(false);

  // Team Live Chat: the author (the server's `mine`) and the tagged team.
  const team = teamMembersOf(post.details);
  const viewer = (viewerName ?? "").trim().toLowerCase();
  const onTeam = viewer !== "" && team.some((m) => m.name.trim().toLowerCase() === viewer);
  const isMember = post.mine === true || onTeam;

  const links = postLinks(post);
  const blogLinks = links.filter((l) => BLOG_KEY.test(l.key));

  const title = post.title ?? "my project";
  const postPath = `/post/${post.id}`;
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const postUrl = `${origin}${postPath}`;
  const promoText = `I just shared "${title}" on I2HUB! 🚀 See the project, its documents and the team behind it here: ${postUrl} #I2HUB #BuildForBharat #ScientificInnovation`;

  const next = () => nextId.current++;

  /** Saves the comment on the server first; it is listed only once saved. */
  async function sendReview() {
    const text = reviewDraft.trim();
    if (!text || reviewBusy) return;
    setReviewBusy(true);
    setReviewError(null);
    try {
      const created = await addComment(post.id, text);
      setReviews((list) => [...list, created]);
      setReviewDraft("");
      onCommentAdded?.();
    } catch {
      setReviewError("Your review was not posted. Try again.");
    } finally {
      setReviewBusy(false);
    }
  }

  /** Reads the saved comments on demand, so a feed of cards makes no extra requests. */
  async function showReviews() {
    if (reviewBusy) return;
    setReviewBusy(true);
    setReviewError(null);
    try {
      setReviews(await fetchComments(post.id));
      setReviewsLoaded(true);
    } catch {
      setReviewError("Reviews could not be loaded.");
    } finally {
      setReviewBusy(false);
    }
  }

  function sendChat() {
    const text = chatDraft.trim();
    if (!text || !isMember) return;
    setChat((list) => [...list, { id: next(), who: "You", text }]);
    setChatDraft("");
  }

  function publishMilestone() {
    if (!msTitle.trim() || !msText.trim()) {
      setMsError("Add a milestone title and a short description.");
      return;
    }
    setMilestones((list) => [{ id: next(), title: msTitle.trim(), date: msDate.trim(), text: msText.trim() }, ...list]);
    setMsTitle("");
    setMsDate("");
    setMsText("");
    setMsError(null);
  }

  async function copyPromo() {
    try {
      await navigator.clipboard.writeText(promoText);
      setCopied("done");
    } catch {
      setCopied("failed");
    }
  }

  /** Sends the Apply tab: the author is notified with everything typed here. */
  async function sendApplication() {
    if (applyBusy || applySent || !applyName.trim() || !applyMessage.trim()) return;
    setApplyBusy(true);
    setApplyError(null);
    try {
      await applyWithDetails(post.id, {
        name: applyName.trim(),
        qualification: applyQualification.trim(),
        experience: applyExperience.trim(),
        message: applyMessage.trim(),
      });
      setApplySent(true);
    } catch {
      setApplyError("Your application was not sent. Try again.");
    } finally {
      setApplyBusy(false);
    }
  }

  function onTabKey(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = tabs.length - 1;
    const to =
      e.key === "ArrowRight" ? (index === last ? 0 : index + 1)
      : e.key === "ArrowLeft" ? (index === 0 ? last : index - 1)
      : e.key === "Home" ? 0
      : e.key === "End" ? last
      : -1;
    if (to < 0) return;
    e.preventDefault();
    setActive(tabs[to].key);
    tabRefs.current[to]?.focus();
  }

  const tabId = (key: TabKey) => `${baseId}-tab-${key}`;
  const panelId = (key: TabKey) => `${baseId}-panel-${key}`;
  const share = encodeURIComponent(postUrl);
  const shareText = encodeURIComponent(promoText);

  return (
    // Above the card's stretched title link, and clicks stay in here.
    <div
      className="relative z-10 space-y-3 rounded-xl border border-[#E2E8F0]/80 bg-[#F8FAFC] p-3"
      onClick={(e) => e.stopPropagation()}
    >
      <div
        role="tablist"
        aria-label="Project workspace"
        className="no-scrollbar flex items-center gap-1 overflow-x-auto border-b border-[#E2E8F0] pb-1.5 text-xs font-bold text-[#777587]"
      >
        {tabs.map((tab, index) => {
          const on = tab.key === active;
          return (
            <button
              key={tab.key}
              ref={(el) => {
                tabRefs.current[index] = el;
              }}
              type="button"
              role="tab"
              id={tabId(tab.key)}
              aria-selected={on}
              aria-controls={panelId(tab.key)}
              tabIndex={on ? 0 : -1}
              onClick={() => setActive(tab.key)}
              onKeyDown={(e) => onTabKey(e, index)}
              className={`shrink-0 cursor-pointer whitespace-nowrap px-3 py-1 transition-colors touch:min-h-11 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary ${
                on ? "border-b border-[#4f46e5] text-[#4f46e5]" : "border-b border-transparent hover:text-ink"
              }`}
            >
              <span aria-hidden="true">{tab.icon}</span> {tab.label}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id={panelId(active)} aria-labelledby={tabId(active)} className="space-y-2.5 text-xs">
        {/* 💬 Public Reviews */}
        {active === "reviews" ? (
          <>
            {reviews.length > 0 ? (
              <ul className="space-y-1.5">
                {reviews.map((r) => (
                  <li key={r.id} className="space-y-1.5 rounded-lg border border-[#E2E8F0] bg-white p-2 text-[#464555]">
                    <p>
                      <strong className="text-[#0b1c30]">{r.mine ? "You" : r.author.displayName}:</strong> {r.body}
                    </p>
                    <ReplyThread
                      postId={post.id}
                      comment={r}
                      compact
                      onTotalChange={(delta) => {
                        if (delta > 0) onCommentAdded?.();
                      }}
                    />
                  </li>
                ))}
              </ul>
            ) : null}
            {!reviewsLoaded && comments > reviews.length ? (
              <button
                type="button"
                disabled={reviewBusy}
                onClick={() => void showReviews()}
                className="text-xs font-semibold text-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-60 touch:inline-flex touch:min-h-11 touch:items-center"
              >
                {`Show ${comments} ${comments === 1 ? "review" : "reviews"}`}
              </button>
            ) : null}
            {reviewError ? (
              <p role="alert" className="text-xs font-medium text-[#b00020]">
                {reviewError}
              </p>
            ) : null}
            <Composer
              label="Peer review"
              placeholder="Add a review"
              value={reviewDraft}
              onChange={setReviewDraft}
              onSend={() => void sendReview()}
              sendLabel="Send review"
            />
          </>
        ) : null}

        {/* 🔒 Team Live Chat */}
        {active === "chat" ? (
          isMember ? (
            <>
              {chat.length > 0 ? (
                <ul className="space-y-1.5">
                  {chat.map((c) => (
                    <li key={c.id} className="flex flex-col rounded-lg border border-[#E2E8F0]/60 bg-[#eef2f8] p-2">
                      <span className="font-mono text-xs font-bold text-[#4f46e5]">{c.who}</span>
                      <p className="text-[#464555]">{c.text}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty>No team updates yet. Only the author and tagged team members see this chat.</Empty>
              )}
              <Composer
                label="Team update"
                placeholder="Write an update"
                value={chatDraft}
                onChange={setChatDraft}
                onSend={sendChat}
                sendLabel="Send team update"
              />
            </>
          ) : (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-line-strong bg-white p-5 text-center">
              <svg viewBox="0 0 24 24" className="h-5 w-5 text-rose-500" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4" />
              </svg>
              <p className="text-xs font-extrabold text-ink">Team Live Chat is private</p>
              <p className="max-w-xs text-xs leading-relaxed text-muted">
                Only the post&apos;s author and its tagged team members can read and post here.
              </p>
            </div>
          )
        ) : null}

        {/* 📝 Research Blogs */}
        {active === "blogs" ? (
          <>
            {blogLinks.length === 0 && milestones.length === 0 ? (
              <Empty>No research blogs or notes are attached to this post yet.</Empty>
            ) : null}
            {blogLinks.length > 0 ? (
              <ul className="space-y-2">
                {blogLinks.map((l) => (
                  <li key={l.key}>
                    <a
                      href={l.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] bg-white p-3 transition-colors hover:border-[#c3c0ff]"
                    >
                      <span className="text-xs font-extrabold text-ink">{l.label}</span>
                      <span className="truncate font-mono text-xs text-[#777587]">{hostOf(l.href)}</span>
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  </li>
                ))}
              </ul>
            ) : null}
            {milestones.length > 0 ? (
              <ul className="space-y-3">
                {milestones.map((m) => (
                  <li key={m.id} className="space-y-1 rounded-xl border border-[#E2E8F0] bg-white p-3">
                    <div className="flex justify-between font-mono text-xs text-[#777587]">
                      <span>{m.date || "Today"}</span>
                      <span className="font-bold text-[#4f46e5]">Research Milestone</span>
                    </div>
                    <h5 className="text-xs font-extrabold text-ink">{m.title}</h5>
                    <p className="leading-relaxed text-[#464555]">{m.text}</p>
                  </li>
                ))}
              </ul>
            ) : null}
            {isMember ? (
              <div className="space-y-2 rounded-xl border border-[#E2E8F0] bg-white p-3">
                <span className={sectionLabel}>Log new research milestone</span>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    aria-label="Milestone title"
                    placeholder="Milestone title"
                    value={msTitle}
                    maxLength={120}
                    onChange={(e) => setMsTitle(e.target.value)}
                    className={inputCls}
                  />
                  <input
                    type="text"
                    aria-label="Milestone date"
                    placeholder="Date..."
                    value={msDate}
                    maxLength={40}
                    onChange={(e) => setMsDate(e.target.value)}
                    className={inputCls}
                  />
                </div>
                <textarea
                  aria-label="Milestone description"
                  rows={2}
                  placeholder="What changed"
                  value={msText}
                  maxLength={2000}
                  onChange={(e) => setMsText(e.target.value)}
                  className={`resize-none ${inputCls}`}
                />
                {msError ? <p role="alert" className="text-xs font-medium text-rose-600">{msError}</p> : null}
                <button
                  type="button"
                  onClick={publishMilestone}
                  className="w-full cursor-pointer rounded-lg bg-[#4f46e5] py-1.5 text-xs font-extrabold text-white shadow transition-colors hover:bg-[#4338CA] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  Publish milestone blog
                </button>
              </div>
            ) : null}
          </>
        ) : null}

        {/* 📁 Code & Document Hub — its own component: links, demo player and the patent / NDA lock. */}
        {active === "hub" ? (
            <>
              <CodeDocumentHub
                post={post}
                // The feed carried the viewer's NDA state, so the server is
                // the authority: signing goes through its endpoint (and the
                // owner approves next), the local ledger only mirrors it.
                onSignNda={post.ndaState !== undefined ? (signature) => signNda(post.id, signature).then(() => undefined) : undefined}
              />
              {/* The documents the person actually uploaded, listed like the rest of the hub. */}
              <AttachmentList
                postId={post.id}
                files={(post.attachments ?? []).filter((file) => !/^image\/(png|jpeg|webp)$/.test(file.contentType))}
                isAuthor={post.mine === true}
              />
            </>
          ) : null}

        {/* 📣 Share & Promote */}
        {active === "promote" ? (
          <div className="space-y-3">
            <span className={sectionLabel}>Social media syndication hub</span>
            <div className="space-y-2.5 rounded-xl border border-[#E2E8F0] bg-white p-3">
              <p className="text-xs text-muted">A ready-to-post draft for this project:</p>
              <textarea
                aria-label="Post draft to share"
                readOnly
                rows={4}
                value={promoText}
                className="w-full resize-none rounded-lg border border-[#E2E8F0]/70 bg-[#F8FAFC] p-2.5 font-mono text-xs text-[#464555] focus:outline-none"
              />
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={copyPromo}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#0F172A] px-3.5 py-1.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-[#1E293B] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  {copied === "done" ? "Copied" : "Copy post draft"}
                </button>
                <a
                  href={`https://www.linkedin.com/sharing/share-offsite/?url=${share}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-[#0077b5] px-3 py-1.5 text-xs font-bold text-white"
                >
                  LinkedIn<span className="sr-only"> (opens in a new tab)</span>
                </a>
                <a
                  href={`https://twitter.com/intent/tweet?text=${shareText}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-black px-3 py-1.5 text-xs font-bold text-white"
                >
                  Share on X<span className="sr-only"> (opens in a new tab)</span>
                </a>
                <a
                  href={`https://wa.me/?text=${shareText}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-[#25D366] px-3 py-1.5 text-xs font-bold text-white"
                >
                  WhatsApp<span className="sr-only"> (opens in a new tab)</span>
                </a>
              </div>
              {copied === "failed" ? (
                <p role="alert" className="text-xs font-medium text-rose-600">
                  Could not copy automatically — select the text above and copy it.
                </p>
              ) : null}
            </div>
            <div className="space-y-1.5 rounded-xl border border-[#E2E8F0] bg-white p-3">
              <span className={sectionLabel}>Link preview</span>
              <div className="overflow-hidden rounded-xl border border-[#E2E8F0]/70 bg-white shadow-sm">
                <div aria-hidden="true" className="h-10 border-b bg-gradient-to-r from-[#FF9933] via-white to-[#128807]" />
                <div className="space-y-1 p-3">
                  <span className="font-mono text-[8px] font-bold uppercase tracking-widest text-[#777587]">I2HUB</span>
                  <h4 className="text-xs font-extrabold leading-tight text-ink">{title}</h4>
                  <p className="text-xs leading-normal text-muted">
                Shared by{' '}
                <UserLink username={post.author.username} className="font-semibold">
                  {post.author.displayName}
                </UserLink>
              </p>
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {/* 💼 Apply (job and internship openings) */}
        {active === "apply" ? (
          applySent ? (
            <Empty>Application sent. The post author has all your details.</Empty>
          ) : (
            <div className="space-y-2">
              <p className="text-[#464555]">
                Tell the post author about yourself. Everything you write goes straight to them.
              </p>
              <label className={sectionLabel} htmlFor={`${baseId}-apply-name`}>Name</label>
              <input
                id={`${baseId}-apply-name`}
                className={inputCls}
                value={applyName}
                onChange={(e) => setApplyName(e.target.value.slice(0, 120))}
                placeholder="Your full name"
                maxLength={120}
              />
              <label className={sectionLabel} htmlFor={`${baseId}-apply-qualification`}>Qualification</label>
              <input
                id={`${baseId}-apply-qualification`}
                className={inputCls}
                value={applyQualification}
                onChange={(e) => setApplyQualification(e.target.value.slice(0, 200))}
                placeholder="Degree or highest qualification"
                maxLength={200}
              />
              <label className={sectionLabel} htmlFor={`${baseId}-apply-experience`}>Experience</label>
              <input
                id={`${baseId}-apply-experience`}
                className={inputCls}
                value={applyExperience}
                onChange={(e) => setApplyExperience(e.target.value.slice(0, 400))}
                placeholder="Relevant experience"
                maxLength={400}
              />
              <label className={sectionLabel} htmlFor={`${baseId}-apply-message`}>Message</label>
              <textarea
                id={`${baseId}-apply-message`}
                className={`${inputCls} resize-y`}
                value={applyMessage}
                onChange={(e) => setApplyMessage(e.target.value.slice(0, 1000))}
                placeholder="Why you are a good fit"
                rows={3}
                maxLength={1000}
              />
              {applyError ? (
                <p role="alert" className="text-xs font-medium text-[#b00020]">{applyError}</p>
              ) : null}
              <button
                type="button"
                disabled={applyBusy || !applyName.trim() || !applyMessage.trim()}
                onClick={() => void sendApplication()}
                className={sendCls}
              >
                {applyBusy ? "Sending…" : "Send"}
              </button>
            </div>
          )
        ) : null}
      </div>
    </div>
  );
}
