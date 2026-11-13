"use client";

import type { RefObject } from "react";

import { POST_DOMAINS } from "@/components/landing/content";
import type { PostDetail, PostStats } from "@/lib/api/engagement";
import { FEED_DOMAIN_IDS, attachmentUrl, feedTags } from "@/lib/api/feed";
import { cardView, domainOfType, fieldText, type CardFact } from "@/lib/posts/post-schema";
import { postTypeLabel } from "@/lib/posts/types";
import { initialsOf } from "@/lib/text";

import { sizeLabel } from "./AttachmentList";
import CommentThread from "./CommentThread";
import DocumentAccessButton from "./DocumentAccessButton";
import EngagementBar from "./EngagementBar";
import Glyph from "./Glyph";
import { BUTTON, FALLBACK_LOOK, LOOKS, timeAgo, TONE } from "./PostCard";
import PostImages from "./PostImages";
import UserLink from "./UserLink";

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
/** What kind of file it is, in words (from its name). */
function fileKind(fileName: string): string {
  const ext = fileName.toLowerCase().split(".").pop() ?? "";
  if (ext === "pdf") return "PDF document";
  if (["doc", "docx", "odt", "rtf"].includes(ext)) return "Word document";
  if (["xls", "xlsx", "ods", "csv"].includes(ext)) return "Excel spreadsheet";
  if (["ppt", "pptx", "odp"].includes(ext)) return "PowerPoint presentation";
  if (["zip", "rar", "7z", "tar", "gz"].includes(ext)) return "ZIP archive";
  if (["png", "jpg", "jpeg", "gif", "webp", "svg"].includes(ext)) return "Picture";
  if (ext === "txt" || ext === "md") return "Text file";
  return ext ? `${ext.toUpperCase()} file` : "File";
}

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
          {status ? <span className={`max-w-full break-words rounded px-2 py-0.5 tabular-nums text-[11px] font-bold uppercase ${TONE[look.pill.tone]}`}>{status}</span> : null}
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
            <span aria-hidden="true" className={`${heading} flex h-12 w-12 shrink-0 items-center justify-center bg-[#4f46e5]/10 text-xl font-bold text-[#4f46e5] ${avatarShape}`}>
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

        {/* Title and text */}
        <h1 className={`${heading} break-words text-3xl font-bold leading-tight tracking-tight text-ink`}>{post.title ?? typeName}</h1>
        {paragraphs.length > 0 ? (
          <div className="flex flex-col gap-4 text-[15px] leading-relaxed text-[#464555]">
            {paragraphs.map((text, index) => (
              <p key={index} className="break-words whitespace-pre-line">
                {text}
              </p>
            ))}
          </div>
        ) : null}

        {/* Pictures first, like the design's project banner */}
        <PostImages
            postId={post.id}
            images={images.map((image) => ({ id: image.id, fileName: image.fileName }))}
            title={post.title}
          />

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

        {files.length > 0 ? (
          <section aria-label="Attachments" className="flex flex-col gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#565e74]">Attachments</h2>
            <ul className="flex flex-col gap-2">
              {files.map((file) => (
                <li key={file.id}>
                  {file.access === "on_request" && file.clean ? (
                    <div className="flex flex-wrap items-center gap-3 rounded-xl bg-[#F8FAFC] p-3">
                      <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white tabular-nums text-[11px] font-bold uppercase text-[#3525cd] shadow-sm">
                        {fileKind(file.fileName)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span className="block truncate text-sm font-semibold text-[#0b1c30]">{file.fileName}</span>
                          <span className="shrink-0 rounded-full bg-[#0F172A] px-2 py-0.5 text-[9px] font-bold text-white">On request</span>
                        </span>
                        <span className="block text-xs text-[#565e74]">{sizeLabel(file.sizeBytes)}</span>
                      </span>
                      <DocumentAccessButton postId={post.id} attachmentId={file.id} fileName={file.fileName} />
                    </div>
                  ) : (
                  <a
                    href={file.clean ? attachmentUrl(post.id, file.id) : undefined}
                    aria-disabled={!file.clean}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`flex items-center gap-3 rounded-xl bg-[#F8FAFC] p-3 transition-colors ${file.clean ? "hover:bg-[#e5eeff]" : "opacity-60"}`}
                  >
                    <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white tabular-nums text-[11px] font-bold uppercase text-[#3525cd] shadow-sm">
                      {fileKind(file.fileName)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-[#0b1c30]">{file.fileName}</span>
                      <span className="block text-xs text-[#565e74]">{sizeLabel(file.sizeBytes)}{file.clean ? "" : " • waiting for a security scan"}</span>
                    </span>
                    {file.clean ? <span className="text-xs font-semibold text-[#3525cd]">Download</span> : null}
                  </a>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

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

      {/* Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] bg-white px-4 py-3.5 sm:px-6 sm:py-4">
        <div className="flex items-center gap-3">{cta}</div>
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
