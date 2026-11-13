import { Paperclip } from "lucide-react";

import { attachmentUrl, type FeedAttachment, type FeedPost } from "@/lib/api/feed";

/**
 * A post's attachments on its feed card, the way LinkedIn shows them:
 *
 *   pictures (PNG / JPEG /   straight in the card — one full width, two side by
 *   WEBP)                    side, three as one large + two stacked, four or more
 *                            as a 2×2 grid with "+N" on the last tile
 *   documents (PDF, DOCX,   the "N files attached" line with a paperclip —
 *   PPTX, XLSX, ZIP)        the format documents have always had on the card
 *
 * Only files the virus scan passed are drawn as pictures; a document counts
 * towards the line whether or not its scan has passed (the line is metadata,
 * not a link — nothing is ever linked before the scan).
 *
 * The attachment list comes from the feed item's `attachments`, parsed by
 * `parsePost`. When an older server sends none — or nothing displayable is
 * left after the scan filter — the card keeps the fallback behaviour: the
 * cover picture (`coverId`) and an "N files attached" line.
 */

export type { FeedAttachment };

const IMAGE_TYPE = /^image\/(png|jpe?g|webp)$/i;

/** The feed item's attachment list, read defensively; null when the feed does not send one. */
export function attachmentsOf(post: FeedPost): FeedAttachment[] | null {
  // Typed by the feed contract, still read as unknown: a page from an older
  // server (or a hand-built fixture) may carry anything here.
  const raw: unknown = post.attachments;
  if (!Array.isArray(raw)) return null;
  return raw.flatMap((item): FeedAttachment[] => {
    if (!item || typeof item !== "object") return [];
    const a = item as Record<string, unknown>;
    if (typeof a.id !== "string" || typeof a.fileName !== "string") return [];
    return [
      {
        id: a.id,
        fileName: a.fileName,
        contentType: typeof a.contentType === "string" ? a.contentType : "",
        sizeBytes: typeof a.sizeBytes === "number" ? a.sizeBytes : 0,
        clean: a.clean === true,
        access: a.access === "on_request" ? "on_request" : "open",
      },
    ];
  });
}

export const isImageAttachment = (a: Pick<FeedAttachment, "contentType" | "fileName">): boolean =>
  IMAGE_TYPE.test(a.contentType) || /\.(png|jpe?g|webp)$/i.test(a.fileName);

/** The "N files attached" line: the card's own count of what is attached. */
function FileCount({ count }: { count: number }) {
  return (
    <p className="flex items-center gap-1.5 text-xs font-medium text-[#565e74]">
      <Paperclip className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
      {count} {count === 1 ? "file" : "files"} attached
    </p>
  );
}

/** The picture caption the card has always shown on its cover. */
function Caption({ text }: { text: string }) {
  return (
    <div className="pointer-events-none absolute bottom-3 left-3 flex items-center gap-2 rounded-lg bg-[#0F172A]/85 px-3 py-1.5 text-xs text-white backdrop-blur-md">
      <svg viewBox="0 0 24 24" className="h-4 w-4 text-[#128807]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M9 3v2M15 3v2M9 19v2M15 19v2M3 9h2M3 15h2M19 9h2M19 15h2M7 7h10v10H7z" />
      </svg>
      <span>{text}</span>
    </div>
  );
}

function ImageGrid({ postId, images, caption }: { postId: string; images: FeedAttachment[]; caption: string }) {
  const shown = images.slice(0, 4);
  const extra = images.length - shown.length;
  const grid =
    shown.length === 1
      ? "grid-cols-1"
      : shown.length === 2
        ? "grid-cols-2"
        : shown.length === 3
          ? "grid-cols-2 grid-rows-2"
          : "grid-cols-2 grid-rows-2";
  return (
    <div
      data-testid="post-images"
      className={`relative z-10 -mx-5 grid gap-0.5 overflow-hidden bg-[#e5eeff] sm:-mx-6 ${grid} ${
        shown.length === 1 ? "aspect-[16/10] sm:aspect-[16/9]" : "aspect-[4/3] sm:aspect-[16/10]"
      }`}
    >
      {shown.map((image, index) => (
        <a
          key={image.id}
          href={attachmentUrl(postId, image.id)}
          target="_blank"
          rel="noopener noreferrer"
          className={`relative block min-h-0 overflow-hidden focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#3525cd] ${
            shown.length === 3 && index === 0 ? "row-span-2" : ""
          }`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={attachmentUrl(postId, image.id)}
            alt={image.fileName}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-300 hover:scale-[1.02]"
          />
          {index === shown.length - 1 && extra > 0 ? (
            <span className="absolute inset-0 flex items-center justify-center bg-[#0F172A]/55 text-2xl font-bold text-white">+{extra}</span>
          ) : null}
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      ))}
      {caption ? <Caption text={caption} /> : null}
    </div>
  );
}

export default function PostMedia({ post, caption }: { post: FeedPost; caption: string }) {
  const list = attachmentsOf(post);

  if (list) {
    // An "on request" picture is not served to readers, so it is counted as a file.
    const images = list.filter((a) => a.clean && isImageAttachment(a) && a.access !== "on_request");
    const docs = list.filter((a) => !isImageAttachment(a) || a.access === "on_request");
    // Anything displayable is drawn here; nothing left (every file still
    // waiting for the scan) falls through to the cover and the count below.
    if (images.length > 0 || docs.length > 0) {
      return (
        <>
          {images.length > 0 ? <ImageGrid postId={post.id} images={images} caption={caption} /> : null}
          {docs.length > 0 ? <FileCount count={docs.length} /> : null}
        </>
      );
    }
  }

  // No list from an older server, or nothing displayable in it: the cover
  // picture and a file count, as before.
  const count = post.attachmentCount ?? 0;
  if (post.coverId) {
    return (
      <div className="relative -mx-5 aspect-[16/10] overflow-hidden bg-[#e5eeff] sm:-mx-6 sm:aspect-[16/9]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={attachmentUrl(post.id, post.coverId)} alt="" loading="lazy" className="h-full w-full object-cover" />
        {caption ? <Caption text={caption} /> : null}
        {count > 1 ? (
          <span className="absolute right-3 top-3 rounded-lg bg-[#0F172A]/85 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-md">
            {count} files attached
          </span>
        ) : null}
      </div>
    );
  }
  if (count > 0) {
    return <FileCount count={count} />;
  }
  return null;
}
