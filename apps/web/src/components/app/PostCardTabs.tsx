"use client";

import Link from "next/link";
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import type { FeedPost } from "@/lib/api/feed";
import { teamMembersOf } from "@/lib/posts/post-schema";

/**
 * The five-tab project workspace under a feed card, laid out like the
 * prototype's "PROJECT MULTI-TAB PORTAL WORKSPACE" (home.html,
 * renderDesktopSocialFeed): a slate box, the tab strip with an underlined
 * active tab, and exactly one panel below it.
 *
 *   💬 Public Reviews        everyone reads and sends observations
 *   🔒 Team Live Chat        author + tagged team only; a locked notice otherwise
 *   📝 Research Blogs        blog / notes links from the post, team can log milestones
 *   📁 Code & Document Hub   repo, document and CAD/BOM links from the post
 *   📣 Share & Promote       a ready post draft, copy button and share links
 *
 * The whole block sits above the card's stretched title link (relative z-10)
 * and stops click propagation, so using a tab never opens the post.
 *
 * Reviews, chat lines and milestones typed here are kept in this card's state
 * only — there are no workspace endpoints yet. Each panel's draft text is kept
 * while switching tabs.
 */

type TabKey = "reviews" | "chat" | "blogs" | "hub" | "promote";

const TABS: readonly { key: TabKey; icon: string; label: string }[] = [
  { key: "reviews", icon: "💬", label: "Public Reviews" },
  { key: "chat", icon: "🔒", label: "Team Live Chat" },
  { key: "blogs", icon: "📝", label: "Research Blogs" },
  { key: "hub", icon: "📁", label: "Code & Document Hub" },
  { key: "promote", icon: "📣", label: "Share & Promote" },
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
const CODE_KEY = /git(hub|lab)?|repo|code|source/i;
const CAD_KEY = /cad|bom|drawing|schematic|blueprint/i;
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
  "w-full rounded-lg border border-[#E2E8F0] bg-white p-2 text-xs text-[#0b1c30] placeholder:text-[#777587] focus:border-[#4f46e5] focus:outline-none focus:ring-2 focus:ring-[#4f46e5]/20";
const sendCls =
  "inline-flex shrink-0 cursor-pointer items-center justify-center rounded-lg bg-[#4f46e5] px-4 py-2 text-xs font-bold text-white shadow transition-colors hover:bg-[#4338CA] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd] disabled:cursor-not-allowed disabled:opacity-50";
const sectionLabel = "block text-[9px] font-bold uppercase tracking-widest text-[#777587]";

function SendIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z" />
    </svg>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-dashed border-[#c3ceec] bg-white px-3 py-2.5 text-[11px] text-[#565e74]">{children}</p>;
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

export default function PostCardTabs({ post, viewerName }: { post: FeedPost; viewerName?: string }) {
  const baseId = useId();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [active, setActive] = useState<TabKey>("reviews");
  const nextId = useRef(1);

  // Each panel keeps its own lines and its own half-typed text.
  const [reviews, setReviews] = useState<Line[]>([]);
  const [reviewDraft, setReviewDraft] = useState("");
  const [chat, setChat] = useState<Line[]>([]);
  const [chatDraft, setChatDraft] = useState("");
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [msTitle, setMsTitle] = useState("");
  const [msDate, setMsDate] = useState("");
  const [msText, setMsText] = useState("");
  const [msError, setMsError] = useState<string | null>(null);
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");

  // Team Live Chat: the author (the server's `mine`) and the tagged team.
  const team = teamMembersOf(post.details);
  const viewer = (viewerName ?? "").trim().toLowerCase();
  const onTeam = viewer !== "" && team.some((m) => m.name.trim().toLowerCase() === viewer);
  const isMember = post.mine === true || onTeam;

  const links = postLinks(post);
  const blogLinks = links.filter((l) => BLOG_KEY.test(l.key));
  const hubLinks = links.filter((l) => !BLOG_KEY.test(l.key));
  const codeLinks = hubLinks.filter((l) => CODE_KEY.test(l.key));
  const cadLinks = hubLinks.filter((l) => !CODE_KEY.test(l.key) && CAD_KEY.test(l.key));
  const docLinks = hubLinks.filter((l) => !CODE_KEY.test(l.key) && !CAD_KEY.test(l.key));
  const files = post.attachmentCount ?? 0;

  const title = post.title ?? "my project";
  const postPath = `/post/${post.id}`;
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const postUrl = `${origin}${postPath}`;
  const promoText = `I just shared "${title}" on I2Hub! 🚀 See the project, its documents and the team behind it here: ${postUrl} #I2Hub #BuildForBharat #ScientificInnovation`;

  const next = () => nextId.current++;

  function sendReview() {
    const text = reviewDraft.trim();
    if (!text) return;
    setReviews((list) => [...list, { id: next(), who: "You", text }]);
    setReviewDraft("");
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

  function onTabKey(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = TABS.length - 1;
    const to =
      e.key === "ArrowRight" ? (index === last ? 0 : index + 1)
      : e.key === "ArrowLeft" ? (index === 0 ? last : index - 1)
      : e.key === "Home" ? 0
      : e.key === "End" ? last
      : -1;
    if (to < 0) return;
    e.preventDefault();
    setActive(TABS[to].key);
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
        className="no-scrollbar flex items-center gap-1 overflow-x-auto border-b border-[#E2E8F0] pb-1.5 text-[11px] font-bold text-[#777587]"
      >
        {TABS.map((tab, index) => {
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
              onClick={(e) => {
                // Every tab stops the click here: it must not fall through
                // to the card or its stretched title link.
                e.stopPropagation();
                e.preventDefault();
                setActive(tab.key);
              }}
              onKeyDown={(e) => onTabKey(e, index)}
              className={`shrink-0 cursor-pointer whitespace-nowrap px-3 py-1 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#3525cd] ${
                on ? "border-b border-[#4f46e5] text-[#4f46e5]" : "border-b border-transparent hover:text-[#0b1c30]"
              }`}
            >
              <span aria-hidden="true">{tab.icon}</span> {tab.label}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id={panelId(active)} aria-labelledby={tabId(active)} className="space-y-2.5 text-[11px]">
        {/* 💬 Public Reviews */}
        {active === "reviews" ? (
          <>
            {reviews.length > 0 ? (
              <ul className="space-y-1.5">
                {reviews.map((r) => (
                  <li key={r.id} className="rounded-lg border border-[#E2E8F0] bg-white p-2 text-[#464555]">
                    <strong className="text-[#0b1c30]">{r.who}:</strong> {r.text}
                  </li>
                ))}
              </ul>
            ) : null}
            <Composer
              label="Post a peer review observation"
              placeholder="Post a peer review observation..."
              value={reviewDraft}
              onChange={setReviewDraft}
              onSend={sendReview}
              sendLabel="Send review"
            />
            <Link
              href={`${postPath}#comments`}
              className="inline-block text-[11px] font-semibold text-[#3525cd] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd]"
            >
              {post.stats.comments > 0
                ? `See all ${post.stats.comments} ${post.stats.comments === 1 ? "comment" : "comments"}`
                : "Open the full discussion"}
            </Link>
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
                      <span className="font-mono text-[9px] font-bold text-[#4f46e5]">{c.who}</span>
                      <p className="text-[#464555]">{c.text}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty>No team updates yet. Only the author and tagged team members see this chat.</Empty>
              )}
              <Composer
                label="Type team sync updates"
                placeholder="Type team sync updates..."
                value={chatDraft}
                onChange={setChatDraft}
                onSend={sendChat}
                sendLabel="Send team update"
              />
            </>
          ) : (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-[#c3ceec] bg-white p-5 text-center">
              <svg viewBox="0 0 24 24" className="h-5 w-5 text-rose-500" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4" />
              </svg>
              <p className="text-xs font-extrabold text-[#0b1c30]">Team Live Chat is private</p>
              <p className="max-w-xs text-[10px] leading-relaxed text-[#565e74]">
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
                      <span className="text-xs font-extrabold text-[#0b1c30]">{l.label}</span>
                      <span className="truncate font-mono text-[9px] text-[#777587]">{hostOf(l.href)}</span>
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
                    <div className="flex justify-between font-mono text-[9px] text-[#777587]">
                      <span>{m.date || "Today"}</span>
                      <span className="font-bold text-[#4f46e5]">Research Milestone</span>
                    </div>
                    <h5 className="text-xs font-extrabold text-[#0b1c30]">{m.title}</h5>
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
                    placeholder="Milestone title (e.g. Test run)..."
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
                  placeholder="Describe breakthrough updates..."
                  value={msText}
                  maxLength={2000}
                  onChange={(e) => setMsText(e.target.value)}
                  className={`resize-none ${inputCls}`}
                />
                {msError ? <p role="alert" className="text-[11px] font-medium text-rose-600">{msError}</p> : null}
                <button
                  type="button"
                  onClick={publishMilestone}
                  className="w-full cursor-pointer rounded-lg bg-[#4f46e5] py-1.5 text-xs font-extrabold text-white shadow transition-colors hover:bg-[#4338CA] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd]"
                >
                  Publish milestone blog
                </button>
              </div>
            ) : null}
          </>
        ) : null}

        {/* 📁 Code & Document Hub */}
        {active === "hub" ? (
          <div className="space-y-3">
            {hubLinks.length === 0 && files === 0 ? (
              <Empty>No code repositories, documents or CAD/BOM files are linked to this post yet.</Empty>
            ) : null}
            {codeLinks.length > 0 ? (
              <div className="space-y-1.5">
                <span className={sectionLabel}>Active repositories</span>
                <ul className="flex flex-col gap-2">
                  {codeLinks.map((l) => (
                    <li key={l.key}>
                      <a
                        href={l.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-2 rounded-lg bg-[#0F172A] px-3 py-2 text-left font-bold text-white shadow transition-colors hover:bg-[#1E293B]"
                      >
                        <span className="shrink-0">{l.label}</span>
                        <span className="truncate font-mono text-[9px] text-slate-300">{hostOf(l.href)}</span>
                        <span className="sr-only"> (opens in a new tab)</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {docLinks.length > 0 || files > 0 ? (
              <div className="space-y-1.5">
                <span className={sectionLabel}>Documents</span>
                <ul className="flex flex-col gap-2">
                  {docLinks.map((l) => (
                    <li key={l.key}>
                      <a
                        href={l.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] bg-white p-2.5 transition-colors hover:border-[#c3c0ff]"
                      >
                        <span className="text-xs font-bold text-[#0b1c30]">{l.label}</span>
                        <span className="truncate font-mono text-[9px] text-[#777587]">{hostOf(l.href)}</span>
                        <span className="sr-only"> (opens in a new tab)</span>
                      </a>
                    </li>
                  ))}
                  {files > 0 ? (
                    <li>
                      <Link
                        href={postPath}
                        className="flex items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] bg-white p-2.5 transition-colors hover:border-[#c3c0ff]"
                      >
                        <span className="text-xs font-bold text-[#0b1c30]">
                          {files} {files === 1 ? "file" : "files"} attached
                        </span>
                        <span className="text-[10px] font-semibold text-[#3525cd]">Open post to download</span>
                      </Link>
                    </li>
                  ) : null}
                </ul>
              </div>
            ) : null}
            {cadLinks.length > 0 ? (
              <div className="space-y-1.5">
                <span className={sectionLabel}>CAD &amp; BOM</span>
                <ul className="flex flex-col gap-2">
                  {cadLinks.map((l) => (
                    <li key={l.key}>
                      <a
                        href={l.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] bg-white p-2.5 transition-colors hover:border-[#c3c0ff]"
                      >
                        <span className="text-xs font-bold text-[#0b1c30]">{l.label}</span>
                        <span className="truncate font-mono text-[9px] text-[#777587]">{hostOf(l.href)}</span>
                        <span className="sr-only"> (opens in a new tab)</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* 📣 Share & Promote */}
        {active === "promote" ? (
          <div className="space-y-3">
            <span className={sectionLabel}>Social media syndication hub</span>
            <div className="space-y-2.5 rounded-xl border border-[#E2E8F0] bg-white p-3">
              <p className="text-[10px] text-[#565e74]">A ready-to-post draft for this project:</p>
              <textarea
                aria-label="Post draft to share"
                readOnly
                rows={4}
                value={promoText}
                className="w-full resize-none rounded-lg border border-[#E2E8F0]/70 bg-[#F8FAFC] p-2.5 font-mono text-[10px] text-[#464555] focus:outline-none"
              />
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={copyPromo}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#0F172A] px-3.5 py-1.5 text-[10px] font-bold text-white shadow-sm transition-colors hover:bg-[#1E293B] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd]"
                >
                  {copied === "done" ? "Copied" : "Copy post draft"}
                </button>
                <a
                  href={`https://www.linkedin.com/sharing/share-offsite/?url=${share}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-[#0077b5] px-3 py-1.5 text-[10px] font-bold text-white"
                >
                  LinkedIn<span className="sr-only"> (opens in a new tab)</span>
                </a>
                <a
                  href={`https://twitter.com/intent/tweet?text=${shareText}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-black px-3 py-1.5 text-[10px] font-bold text-white"
                >
                  Share on X<span className="sr-only"> (opens in a new tab)</span>
                </a>
                <a
                  href={`https://wa.me/?text=${shareText}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-[#25D366] px-3 py-1.5 text-[10px] font-bold text-white"
                >
                  WhatsApp<span className="sr-only"> (opens in a new tab)</span>
                </a>
              </div>
              {copied === "failed" ? (
                <p role="alert" className="text-[10px] font-medium text-rose-600">
                  Could not copy automatically — select the text above and copy it.
                </p>
              ) : null}
            </div>
            <div className="space-y-1.5 rounded-xl border border-[#E2E8F0] bg-white p-3">
              <span className={sectionLabel}>Link preview</span>
              <div className="overflow-hidden rounded-xl border border-[#E2E8F0]/70 bg-white shadow-sm">
                <div aria-hidden="true" className="h-10 border-b bg-gradient-to-r from-[#FF9933] via-white to-[#128807]" />
                <div className="space-y-1 p-3">
                  <span className="font-mono text-[8px] font-bold uppercase tracking-widest text-[#777587]">I2Hub</span>
                  <h4 className="text-xs font-extrabold leading-tight text-[#0b1c30]">{title}</h4>
                  <p className="text-[9px] leading-normal text-[#565e74]">Shared by {post.author.displayName}</p>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
