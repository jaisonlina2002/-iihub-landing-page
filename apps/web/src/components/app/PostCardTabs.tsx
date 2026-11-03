import { useEffect, useId, useState, type FormEvent } from "react";

import type { FeedPost } from "@/lib/api/feed";
import { fieldText } from "@/lib/posts/post-schema";

import Glyph from "./Glyph";

/**
 * The prototype's "Project Multi-Tab Portal Workspace": the five tabs every
 * feed card carries under its content, and the one panel below them.
 *
 *   💬 Public Reviews     - peer review observations, newest last
 *   🔒 Team Live Chat     - team-only sync messages
 *   📝 Research Blogs     - milestone log with its own publish form
 *   📁 Code & Document Hub - protected (NDA) unless this is the author's post
 *   📣 Share & Promote    - ready-made promo draft, copy + share buttons
 *
 * Everything here is local to the card: the tabs switch instantly and each
 * panel keeps what was typed while you move between them (all five stay
 * mounted; the inactive ones are `hidden`). Nothing is sent anywhere - there
 * is no reviews/chat API behind this yet, so a typed observation lives for
 * the session and disappears on reload, never pretending otherwise.
 */

const TABS = [
  { id: "reviews", emoji: "\u{1F4AC}", label: "Public Reviews" },
  { id: "chat", emoji: "\u{1F512}", label: "Team Live Chat" },
  { id: "blog", emoji: "\u{1F4DD}", label: "Research Blogs" },
  { id: "assets", emoji: "\u{1F4C1}", label: "Code & Document Hub" },
  { id: "promote", emoji: "\u{1F4E3}", label: "Share & Promote" },
] as const;

type TabId = (typeof TABS)[number]["id"];

const PATH = {
  send: "M22 2 11 13M22 2l-7 20-4-9-9-4z",
  lock: "M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4",
  file: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6",
  repo: "m16 18 6-6-6 6M8 6l-6 6 6 6",
} as const;

/** The shared input styling of the panel forms. */
const INPUT =
  "min-w-0 flex-1 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0b1c30] placeholder:text-[#9a97ab] focus:border-[#3525cd] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3525cd]/25";

const SEND_BUTTON =
  "flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-[#3525cd] text-white transition hover:bg-[#2b1ea8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd]";

const GHOST_BUTTON =
  "cursor-pointer rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-[#0b1c30] transition hover:border-[#b8b3ff] hover:text-[#3525cd] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd]";

const EMPTY_ITEM =
  "rounded-lg border border-dashed border-[#c3ceec] bg-white px-3 py-2.5 text-xs text-[#777587]";

/** The empty state of a list that has nothing in it yet. */
function Empty({ children }: { children: React.ReactNode }) {
  return <li className={EMPTY_ITEM}>{children}</li>;
}

/** 💬 Public Reviews: observations, newest last, sent from the one input. */
function ReviewsPanel() {
  const [reviews, setReviews] = useState<string[]>([]);
  const [draft, setDraft] = useState("");

  const send = (event: FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setReviews((previous) => [...previous, text]);
    setDraft("");
  };

  return (
    <div className="flex flex-col gap-2.5">
      <ul className="flex flex-col gap-2">
        {reviews.length === 0 ? <Empty>No peer reviews yet — be the first to share an observation.</Empty> : null}
        {reviews.map((review, index) => (
          <li
            key={index}
            className="rounded-lg border border-[#E2E8F0] bg-white p-2.5 text-sm leading-relaxed text-[#464555]"
          >
            <strong className="font-bold text-[#0b1c30]">You: </strong>
            {review}
          </li>
        ))}
      </ul>
      <form onSubmit={send} className="flex items-center gap-2">
        <input
          type="text"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          aria-label="Post a peer review observation"
          placeholder="Post a peer review observation..."
          className={INPUT}
        />
        <button type="submit" aria-label="Send review" className={SEND_BUTTON}>
          <Glyph d={PATH.send} className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}

/** 🔒 Team Live Chat: team sync messages, newest last. */
function ChatPanel() {
  const [messages, setMessages] = useState<string[]>([]);
  const [draft, setDraft] = useState("");

  const send = (event: FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setMessages((previous) => [...previous, text]);
    setDraft("");
  };

  return (
    <div className="flex flex-col gap-2.5">
      <ul className="flex flex-col gap-2">
        {messages.length === 0 ? (
          <Empty>Team-only space — messages here stay with this project&apos;s team.</Empty>
        ) : null}
        {messages.map((message, index) => (
          <li key={index} className="rounded-lg border border-[#E2E8F0] bg-white p-2.5 text-sm">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-wide text-[#565e74]">you</span>
            <p className="mt-0.5 break-words text-[#464555]">{message}</p>
          </li>
        ))}
      </ul>
      <form onSubmit={send} className="flex items-center gap-2">
        <input
          type="text"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          aria-label="Type team sync updates"
          placeholder="Type team sync updates..."
          className={INPUT}
        />
        <button type="submit" aria-label="Send message" className={SEND_BUTTON}>
          <Glyph d={PATH.send} className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}

interface Milestone {
  title: string;
  date: string;
  text: string;
}

/** 📝 Research Blogs: the milestone log with its own publish form. */
function BlogPanel() {
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [text, setText] = useState("");

  const publish = (event: FormEvent) => {
    event.preventDefault();
    const heading = title.trim();
    if (!heading) return;
    setMilestones((previous) => [
      { title: heading, date: date || new Date().toISOString().slice(0, 10), text: text.trim() },
      ...previous,
    ]);
    setTitle("");
    setDate("");
    setText("");
  };

  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-2">
        {milestones.length === 0 ? <Empty>No research milestones logged yet.</Empty> : null}
        {milestones.map((milestone, index) => (
          <li key={index} className="rounded-lg border border-[#E2E8F0] bg-white p-2.5">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-semibold uppercase tracking-wide text-[#565e74]">
              <time>{milestone.date}</time>
              <span className="text-[#3525cd]">Research Milestone</span>
            </p>
            <p className="mt-1 break-words text-sm font-bold text-[#0b1c30]">{milestone.title}</p>
            {milestone.text ? (
              <p className="mt-0.5 break-words text-sm text-[#464555]">{milestone.text}</p>
            ) : null}
          </li>
        ))}
      </ul>
      <form onSubmit={publish} className="flex flex-col gap-2 rounded-lg border border-[#E2E8F0] bg-white p-2.5">
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            aria-label="Milestone title"
            placeholder="Milestone title"
            className={INPUT}
          />
          <input
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            aria-label="Milestone date"
            className="min-w-0 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0b1c30] focus:border-[#3525cd] focus:outline-none sm:w-40"
          />
        </div>
        <textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          aria-label="Milestone notes"
          placeholder="What changed in the research?"
          rows={2}
          className="min-w-0 resize-none rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0b1c30] placeholder:text-[#9a97ab] focus:border-[#3525cd] focus:outline-none"
        />
        <button
          type="submit"
          className="cursor-pointer self-end rounded-lg bg-[#3525cd] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#2b1ea8]"
        >
          Publish Milestone Blog
        </button>
      </form>
    </div>
  );
}

/** 📁 Code & Document Hub: protected behind the NDA, as on the prototype. */
function AssetsPanel({ post }: { post: FeedPost }) {
  // The author always reads their own hub; everyone else starts protected
  // (the NDA button is the prototype's local unlock - there is no NDA API).
  const [unlocked, setUnlocked] = useState(post.mine === true);
  const repo = fieldText(post.postType, post.details, "repo");
  const files = post.attachmentCount ?? 0;

  if (!unlocked) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-lg border-2 border-dashed border-[#c3ceec] bg-white px-4 py-6 text-center">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#EEF2FF] text-[#3525cd]">
          <Glyph d={PATH.lock} className="h-5 w-5" />
        </span>
        <h4 className="text-sm font-bold text-[#0b1c30]">Code &amp; Document Hub is Protected</h4>
        <p className="max-w-sm text-xs leading-relaxed text-[#565e74]">
          Sign a digital NDA to reveal the GitHub link, Google Drive link, research PDFs, and hardware demo video.
        </p>
        <button
          type="button"
          onClick={() => setUnlocked(true)}
          className="mt-1 cursor-pointer rounded-lg border border-[#C7D2FE] bg-[#EEF2FF] px-3 py-1.5 text-xs font-semibold text-[#3525cd] transition hover:bg-[#E0E7FF] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd]"
        >
          Sign NDA to Unlock
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <section className="rounded-lg border border-[#E2E8F0] bg-white p-2.5">
        <h4 className="text-[11px] font-black uppercase tracking-wider text-[#565e74]">Accredited Research Documents</h4>
        {files > 0 ? (
          <ul className="mt-1.5 flex flex-col gap-1">
            <li className="flex items-center gap-2 text-sm text-[#464555]">
              <Glyph d={PATH.file} className="h-4 w-4 shrink-0 text-[#3525cd]" />
              {files} attached {files === 1 ? "file" : "files"}
            </li>
          </ul>
        ) : (
          <p className="mt-1.5 text-sm text-[#777587]">No documents attached yet.</p>
        )}
      </section>
      <section className="rounded-lg border border-[#E2E8F0] bg-white p-2.5">
        <h4 className="text-[11px] font-black uppercase tracking-wider text-[#565e74]">Active Repositories</h4>
        {repo ? (
          <a
            href={repo}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1.5 inline-flex items-center gap-1.5 text-sm font-semibold text-[#3525cd] hover:underline"
          >
            <Glyph d={PATH.repo} className="h-4 w-4" />
            GitHub repository
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        ) : (
          <p className="mt-1.5 text-sm text-[#777587]">No repository linked yet.</p>
        )}
      </section>
    </div>
  );
}

/** 📣 Share & Promote: the promo draft, copy, the three share intents, OG card. */
function PromotePanel({ post }: { post: FeedPost }) {
  const [link, setLink] = useState("");
  const [promo, setPromo] = useState("");
  const [copied, setCopied] = useState(false);

  // The promo text embeds this page's own origin, so it is composed in the
  // browser after mount (the server render has no window to ask).
  useEffect(() => {
    const url = `${window.location.origin}/post/${post.id}`;
    setLink(url);
    setPromo(
      `I just verified my project "${post.title ?? "my project"}" on the Indian Innovators Hub! \u{1F680}\n\n` +
        `Read the full project breakdown and follow our progress here: ${url}\n\n` +
        `#IndiaInnovatorsHub #BuildForBharat #ScientificInnovation`,
    );
  }, [post.id, post.title]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(promo);
      setCopied(true);
    } catch {
      // Clipboard unavailable (insecure context, denied): the draft above
      // stays selectable, so the text is never lost.
    }
  };

  const openShare = (kind: "linkedin" | "x" | "whatsapp") => {
    const url =
      kind === "linkedin"
        ? `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(link)}`
        : kind === "x"
          ? `https://twitter.com/intent/tweet?text=${encodeURIComponent(`${promo}\n${link}`)}`
          : `https://wa.me/?text=${encodeURIComponent(`${promo}\n${link}`)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="flex flex-col gap-3">
      <h4 className="text-[11px] font-black uppercase tracking-wider text-[#565e74]">Social Media Syndication Hub</h4>
      <textarea
        readOnly
        value={promo}
        aria-label="Promo draft"
        rows={4}
        className="resize-none rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 font-mono text-xs leading-relaxed text-[#464555] focus:border-[#3525cd] focus:outline-none"
      />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={copy}
          className="cursor-pointer rounded-lg bg-[#3525cd] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#2b1ea8]"
        >
          {copied ? "Copied!" : "Copy Post Draft"}
        </button>
        <button type="button" onClick={() => openShare("linkedin")} className={GHOST_BUTTON}>
          LinkedIn
        </button>
        <button type="button" onClick={() => openShare("x")} className={GHOST_BUTTON}>
          Share X
        </button>
        <button type="button" onClick={() => openShare("whatsapp")} className={GHOST_BUTTON}>
          WhatsApp
        </button>
      </div>
      {/* The OpenGraph card other sites will show when the link is shared. */}
      <div className="overflow-hidden rounded-lg border border-[#E2E8F0] bg-white">
        <div
          aria-hidden="true"
          className="h-8 bg-gradient-to-r from-[#FF9933] via-white to-[#128807] border-b border-[#E2E8F0]"
        />
        <div className="p-2.5">
          <p className="text-[10px] font-black tracking-widest text-[#565e74]">IIHUB VERIFIED HOLDER</p>
          <p className="mt-0.5 break-words text-sm font-bold text-[#0b1c30]">{post.title}</p>
          <p className="mt-0.5 line-clamp-2 text-xs text-[#565e74]">{(post.excerpt ?? "").slice(0, 140)}</p>
        </div>
      </div>
    </div>
  );
}

/** The five-tab workspace, drawn under every feed card's content. */
export default function PostCardTabs({ post }: { post: FeedPost }) {
  // Unique ids per card instance: a feed shows many cards at once.
  const uid = useId();
  const [active, setActive] = useState<TabId>("reviews");
  // Panels are built the first time their tab is opened and then kept, so a
  // feed of many cards starts with one panel each and nothing typed is lost
  // when you switch away and back.
  const [visited, setVisited] = useState<ReadonlySet<TabId>>(() => new Set<TabId>(["reviews"]));

  const open = (id: TabId) => {
    setVisited((previous) => (previous.has(id) ? previous : new Set(previous).add(id)));
    setActive(id);
  };

  const panel = (id: TabId, content: React.ReactNode) => (
    <div
      role="tabpanel"
      id={`${uid}${id}-panel`}
      aria-labelledby={`${uid}${id}`}
      hidden={active !== id}
      className="pt-3"
    >
      {visited.has(id) ? content : null}
    </div>
  );

  return (
    <div className="rounded-xl border border-[#E2E8F0]/80 bg-[#F8FAFC] p-3">
      <div
        role="tablist"
        aria-label="Project workspace"
        className="flex items-center gap-1 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`${uid}${tab.id}`}
            aria-controls={`${uid}${tab.id}-panel`}
            aria-selected={active === tab.id}
            onClick={() => open(tab.id)}
            className={`shrink-0 whitespace-nowrap rounded-t-md border-b-2 px-3 py-1 text-[11px] font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd] ${
              active === tab.id
                ? "border-[#3525cd] text-[#3525cd]"
                : "border-[#E2E8F0] text-[#777587] hover:border-[#c3ceec] hover:text-[#0b1c30]"
            }`}
          >
            <span aria-hidden="true">{tab.emoji}</span> {tab.label}
          </button>
        ))}
      </div>
      {panel("reviews", <ReviewsPanel />)}
      {panel("chat", <ChatPanel />)}
      {panel("blog", <BlogPanel />)}
      {panel("assets", <AssetsPanel post={post} />)}
      {panel("promote", <PromotePanel post={post} />)}
    </div>
  );
}
