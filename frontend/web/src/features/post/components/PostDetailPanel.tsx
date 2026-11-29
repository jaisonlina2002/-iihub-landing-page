"use client";

import type { RefObject } from "react";
import { useEffect, useState } from "react";

import { POST_DOMAINS } from "@/features/landing/content";
import type { PostDetail, PostStats } from "@/features/feed/api/engagement";
import { FEED_DOMAIN_IDS, feedTags, type NdaState } from "@/features/feed/api/feed";
import { signNda } from "@/features/post/api/nda";
import { cardView, domainOfType, fieldText, IP_INDEPENDENCE_NOTICE, patentDetailsOf, type CardFact } from "@/features/post/post-schema";
import { publicPreviewUrl } from "@/features/feed/api/feed";
import { postTypeLabel } from "@/features/post/types";
import { showsWorkspace } from "@/features/post/workspace";
import { initialsOf } from "@/shared/utils/text";

import AttachmentList from "./AttachmentList";
import ApplyButton from "./ApplyButton";
import { ndaLabelOf, NdaSignatureModal } from "./CodeDocumentHub";
import CommentThread from "../../feed/components/CommentThread";
import EngagementBar from "../../feed/components/EngagementBar";
import Glyph from "../../../shared/ui/Glyph";
import OpeningApplyButton from "./OpeningApplyButton";
import { BUTTON, FALLBACK_LOOK, LOOKS, timeAgo, TONE } from "./PostCard";
import { attachmentImageUrl, attachmentSrcSet, attachmentUrl } from "@/features/feed/api/feed";

import PostImages from "./PostImages";
import UserLink from "../../profile/components/UserLink";

/**
 * One post in full, laid out like the design's post-detail modal: a header
 * (domain, status, "Esc to close"), the author, the mentor line, the title,
 * the whole text, every field as a tile, the comments, and a footer with the
 * main button and the like / reshare / share buttons.
 *
 * The same panel is the modal over the feed (`onClose` given) and the body of
 * the /post/:id page (no `onClose`). Nothing is invented: a field the author
 * left empty is not shown, and there is no NDA box, download or bookmark
 * because the platform has none of those.
 */
export default function PostDetailPanel({
  post,
  onClose,
  onStats,
  onCommentCount,
  commentsId,
  inputRef,
  scrollBody = false,
}: {
  post: PostDetail;
  /** Given in the modal: shows "Esc to close" and the close button. */
  onClose?: () => void;
  onStats?: (stats: PostStats) => void;
  onCommentCount?: (count: number) => void;
  /** Id of the comments block, so a Comment button can scroll to it. */
  commentsId?: string;
  inputRef?: RefObject<HTMLTextAreaElement | null>;
  /** In the modal the middle scrolls between the fixed header and footer. */
  scrollBody?: boolean;
}) {
  const typeName = postTypeLabel(post.postType) ?? post.postType;
  const domain = domainOfType(post.postType);
  const domainTitle = domain ? POST_DOMAINS[FEED_DOMAIN_IDS.indexOf(domain)]?.title ?? "" : "";
  const look = LOOKS[post.postType] ?? FALLBACK_LOOK;
  const view = cardView(post.postType, post.details);
  const f = (key: string) => fieldText(post.postType, post.details, key);
  const status = look.pill.text(f, view).trim();
  const when = timeAgo(post.publishedAt);
  const tags = feedTags(post);
  const paragraphs = (post.body ?? "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const accountLine = post.accountType.charAt(0).toUpperCase() + post.accountType.slice(1);
  // Public patent record, collected when the post is marked Patented.
  const patentRecord = patentDetailsOf(post.details);

  // The NDA gate (objective #5): the server withholds the body, images and
  // files of a gated post, so they arrive as null / [] anyway — the lock card
  // below says why and offers the signing. `ndaState` is the viewer's place
  // in the flow; absent (older server) there is nothing to lock here.
  const [serverState, setServerState] = useState<NdaState | undefined>(post.ndaState);
  const [modalOpen, setModalOpen] = useState(false);
  useEffect(() => {
    setServerState(post.ndaState);
  }, [post.ndaState]);
  const locked =
    post.gated === true &&
    post.mine !== true &&
    serverState !== "approved" &&
    serverState !== "owner";
  /** Signing: the server records it; the owner approves next, so we wait. */
  async function signWith(signature: string) {
    await signNda(post.id, signature);
    setServerState("pending");
  }

  // Every filled field becomes a tile; what is already under the name or in the mentor line is not repeated.
  const tiles: CardFact[] = [...view.stats, ...view.facts].filter((s) => s.value !== view.sub && s.key !== view.lead?.key);
  const avatarShape = look.square ? "rounded-xl" : "rounded-xl";
  // An "on request" picture is not served to readers: it is listed as a file instead.
  const images = (post.attachments ?? []).filter(
    (a) => a.clean && a.access !== "on_request" && /^image\/(png|jpeg)$/.test(a.contentType),
  );
  const files = (post.attachments ?? []).filter((a) => !images.includes(a));

  const cta = view.cta ? (
    <a
      href={view.cta.href}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-xl px-5 text-sm font-bold shadow-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${BUTTON[look.button]}`}
    >
      {view.cta.label}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  ) : null;

  const heading = "font-heading";

  return (
    <div className={`flex w-full flex-col overflow-hidden rounded-2xl bg-white shadow-[0_20px_25px_-5px_rgba(15,23,42,0.18),0_8px_10px_-6px_rgba(15,23,42,0.08)] ${scrollBody ? "max-h-[calc(100dvh-3rem)]" : ""}`}>
      {/* Header */}
      <div className="flex items-center justify-between gap-3 border-b border-[#E2E8F0] bg-white px-4 py-3.5 sm:px-6 sm:py-4">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          {domainTitle ? <span className="break-words text-xs font-semibold uppercase tracking-wider text-primary">{domainTitle}</span> : null}
          {domainTitle && status ? <span aria-hidden="true" className="text-muted">•</span> : null}
          {status ? <span className={`max-w-full break-words rounded px-2 py-0.5 tabular-nums text-xs font-bold uppercase ${TONE[look.pill.tone]}`}>{status}</span> : null}
        </div>
        {onClose ? (
          <div className="flex shrink-0 items-center gap-2">
            <span className="hidden rounded bg-[#F8FAFC] px-2 py-1 tabular-nums text-xs text-muted sm:inline-block">ESC to close</span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close post"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-[#F8FAFC] text-ink transition-colors hover:bg-[#e5eeff] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
        ) : null}
      </div>

      {/* Body */}
      <div className={`flex flex-col gap-6 p-4 sm:p-6 ${scrollBody ? "overflow-y-auto" : ""}`}>
        {/* Author */}
        <div className="flex items-center gap-3">
          {post.author.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img loading="lazy" decoding="async" src={post.author.avatarUrl} alt="" className={`h-12 w-12 shrink-0 object-cover ${avatarShape}`} />
          ) : (
            <span aria-hidden="true" className={`${heading} flex h-12 w-12 shrink-0 items-center justify-center bg-primary/10 text-xl font-bold text-primary ${avatarShape}`}>
              {initialsOf(post.author.displayName)}
            </span>
          )}
          <div className="flex min-w-0 flex-col">
            <UserLink
                username={post.author.username}
                className={`${heading} break-words text-xl font-bold leading-tight text-ink`}
              >
                {post.author.displayName}
              </UserLink>
            <p className="text-[13px] text-muted">{view.sub ?? accountLine}</p>
            {when ? (
              <p className="mt-0.5 tabular-nums text-xs text-muted">
                Published <time dateTime={post.publishedAt}>{when}</time>
              </p>
            ) : null}
          </div>
        </div>

        {/* Mentor line */}
        {view.lead ? (
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-[#F8FAFC] p-3.5 text-[13px]">
            <Glyph d="M3 9l9-5 9 5-9 5-9-5zM7 11v5c0 1 2.2 2.5 5 2.5s5-1.5 5-2.5v-5" className="h-[18px] w-[18px] shrink-0 text-primary" />
            <span className="font-medium text-muted">{view.lead.label}:</span>
            <span className="min-w-0 break-words font-semibold text-ink">{view.lead.value}</span>
          </div>
        ) : null}

        {/* Public preview image (visible to everyone, even on NDA-gated posts). */}
        {typeof post.details?.publicPreviewAttachmentId === 'string' && post.details.publicPreviewAttachmentId ? (
          <div className="overflow-hidden rounded-xl border border-slate-200">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={publicPreviewUrl(post.id, 960)}
              alt="Public preview"
              className="h-auto w-full object-cover"
              loading="lazy"
            />
          </div>
        ) : null}

        {/* Title and text */}
        <h1 className={`${heading} break-words text-3xl font-bold leading-tight tracking-tight text-ink`}>{post.title ?? typeName}</h1>
        {locked ? (
          /* The NDA lock: facts stay, the protected text and files do not. */
          <section aria-label="Protected content" className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-line-strong bg-white p-6 text-center">
            <svg viewBox="0 0 24 24" className="h-6 w-6 text-rose-500" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4" />
            </svg>
            <p className="text-sm font-extrabold text-ink">This post is behind an NDA</p>
            {serverState === "pending" ? (
              <>
                <p className="max-w-md text-sm leading-relaxed text-muted">
                  Your NDA is signed and waiting for the owner&apos;s approval. The full description,
                  pictures and files appear here as soon as it is granted.
                </p>
                <p role="status" className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800">
                  <span aria-hidden="true">⏳</span> Awaiting owner approval
                </p>
              </>
            ) : (
              <>
                <p className="max-w-md text-sm leading-relaxed text-muted">
                  The author has marked this project <strong className="text-ink">{ndaLabelOf(post.details)}</strong>.
                  Sign the digital NDA to read the full description, see the pictures and download the files.
                  The owner approves each signing.
                </p>
                {serverState === "revoked" ? (
                  <p className="max-w-md text-sm font-semibold text-rose-600">
                    Your earlier access was withdrawn by the owner. You can sign again.
                  </p>
                ) : null}
                <button
                  type="button"
                  onClick={() => setModalOpen(true)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-rose-600 px-5 py-2.5 text-sm font-bold text-white shadow transition-colors hover:bg-rose-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600"
                >
                  Sign NDA to Unlock
                </button>
              </>
            )}
          </section>
        ) : paragraphs.length > 0 ? (
          <div className="flex flex-col gap-4 text-[15px] leading-relaxed text-[#464555]">
            {paragraphs.map((text, index) => (
              <p key={index} className="break-words whitespace-pre-line">
                {text}
              </p>
            ))}
          </div>
        ) : null}

        {/* Patent record — public register details of a patented post, shown
            directly below the description. */}
        {patentRecord.length > 0 ? (
          <section aria-label="Patent record" className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="mb-3 flex items-center gap-2">
              <Glyph d="M12 3l6 3v5c0 4.4-3.4 8.2-6 9-2.6-.8-6-4.6-6-9V6l6-3z" className="h-[18px] w-[18px] shrink-0 text-rose-600" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-ink">Patent record</h2>
            </div>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
              {patentRecord.map((item) => (
                <div key={item.label} className="flex min-w-0 flex-col gap-0.5">
                  <dt className="text-xs font-medium uppercase tracking-wider text-muted">{item.label}</dt>
                  <dd className="break-words text-sm font-semibold text-ink">{item.value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 border-t border-slate-100 pt-2.5 text-xs leading-5 text-muted">{IP_INDEPENDENCE_NOTICE}</p>
          </section>
        ) : null}

        {locked ? null : (
          <>
            {/* Pictures first, like the design's project banner */}
            <PostImages
                postId={post.id}
                images={images.map((image) => ({
                id: image.id,
                fileName: image.fileName,
                src: attachmentImageUrl(post.id, image.id, 480),
                srcSet: attachmentSrcSet(post.id, image.id),
                sizes: '(max-width: 768px) 100vw, 960px',
                fullSrc: attachmentUrl(post.id, image.id),
              }))}
                title={post.title}
              />
          </>
        )}

        {/* Every field as a tile */}
        {tiles.length > 0 ? (
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {tiles.map((tile) => (
              <div key={tile.key} className="flex min-w-0 flex-col gap-1 rounded-xl bg-[#F8FAFC] p-4">
                <dt className="text-xs font-medium uppercase tracking-wider text-muted">{tile.label}</dt>
                <dd className="break-words font-heading tabular-nums text-lg font-bold leading-6 text-ink">{tile.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}

        {locked || files.length === 0 ? null : (
          <section
            aria-label={showsWorkspace(post.postType) ? "Code & Document Hub" : "Attachments"}
            className="flex flex-col gap-2"
          >
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
              {showsWorkspace(post.postType) ? "Code & Document Hub" : "Attachments"}
            </h2>
            <AttachmentList postId={post.id} files={files} isAuthor={post.mine === true} />
          </section>
        )}

        {view.deadline && !tiles.some((t) => t.value === view.deadline?.value) ? (
          <p className={`text-[13px] ${view.deadline.past ? "font-semibold text-[#ba1a1a]" : "text-muted"}`}>
            {view.deadline.label}
            {view.deadline.past ? " (closed)" : ""}: <strong className="text-ink">{view.deadline.value}</strong>
          </p>
        ) : null}

        {tags.length > 0 ? (
          <ul aria-label="Tags" className="flex flex-wrap items-center gap-2">
            {tags.map((t) => (
              <li key={t} className="rounded-full bg-[#e5eeff] px-2.5 py-1 text-xs font-semibold text-ink">
                #{t}
              </li>
            ))}
          </ul>
        ) : null}

        {/* Comments */}
        <div id={commentsId} className="pt-2">
          <CommentThread postId={post.id} onCount={onCommentCount} inputRef={inputRef} total={post.stats.comments} />
        </div>
      </div>

      {/* The signing modal for the lock above (server-authority: free, waits for approval) */}
      {locked && modalOpen ? (
        <NdaSignatureModal
          statusLabel={ndaLabelOf(post.details)}
          authorName={post.author.displayName}
          serverLedger
          cost={0}
          sign={signWith}
          onClose={() => setModalOpen(false)}
        />
      ) : null}

      {/* Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] bg-white px-4 py-3.5 sm:px-6 sm:py-4">
        {/* One Apply path per opening. A published application link/email is
            the author's chosen route; only when it is absent do we offer the
            in-app application (resume + note / one-click Apply). */}
        <div className="flex flex-wrap items-center gap-3">
          {cta}
          {!view.cta ? <ApplyButton post={post} /> : null}
          {!view.cta ? (
            <OpeningApplyButton
              postId={post.id}
              postType={post.postType}
              accountType={post.accountType}
              mine={post.mine}
              applied={post.applied}
            />
          ) : null}
        </div>
        <EngagementBar
          variant="icons"
          postId={post.id}
          title={post.title ?? typeName}
          initial={post.stats}
          onStats={onStats}
          onCommentClick={() => document.getElementById(commentsId ?? "comments")?.scrollIntoView({ behavior: "smooth", block: "start" })}
        />
      </div>
    </div>
  );
}
