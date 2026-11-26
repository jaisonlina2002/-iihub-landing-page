import { Paperclip } from "lucide-react";

import { attachmentUrl, type FeedAttachment, type FeedPost } from "@/features/feed/api/feed";
import { showsWorkspace } from "@/features/post/workspace";
import { UploadScanStatus, isUploadScanPending, type UploadScanState } from "@/shared/ui/UploadScanStatus";

import AttachmentList from "./AttachmentList";
import PostImages from "./PostImages";

/**
 * A post's attachments on its feed card:
 *
 *   pictures (PNG / JPEG /   straight in the post, below its text, always whole
 *   WEBP)                    and never cropped (see PostImages), each opening the
 *                            full-size viewer
 *   documents (PDF, DOCX,   the "N files attached" line; the files themselves are
 *   PPTX, XLSX, ZIP, code)  listed in the card's Code & Document Hub tab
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
        scanStatus:
          typeof a.scanStatus === 'string' &&
          ['pending', 'clean', 'infected', 'failed', 'stalled'].includes(a.scanStatus)
            ? (a.scanStatus as FeedAttachment['scanStatus'])
            : undefined,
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

export default function PostMedia({ post }: { post: FeedPost }) {
  const list = attachmentsOf(post);
  // Post pictures (uploaded as pictures: scanned, re-encoded, location data
  // removed) come first, in the author's order, with captions and alt text.
  const pictures = (post.images ?? []).map((image, index) => ({
    id: image.assetId,
    fileName: image.caption || `Picture ${index + 1}`,
    src: image.url,
    fullSrc: image.urls['1600'] ?? image.url,
    alt: image.altText,
    caption: image.caption,
  }));

  if (list) {
    // An "on request" picture is not served to readers, so it is counted as a file.
    const images = [
      ...pictures,
      ...list.filter((a) => a.clean && isImageAttachment(a) && a.access !== "on_request"),
    ];
    const docs = list.filter((a) => !isImageAttachment(a) || a.access === "on_request");
    const showInlineAttachments = docs.length > 0 && !showsWorkspace(post.postType);
    // Pending/stalled files show neutral upload status; failed are author-only.
    // The inline AttachmentList already renders these states, so only add notices when it is not shown.
    const waiting = list.filter(
      (a) => !a.clean && isUploadScanPending((a.scanStatus ?? "pending") as UploadScanState),
    );
    const failed = list.filter((a) => a.scanStatus === "failed");
    const notices = (
      <>
        {waiting.map((a) => {
          const status = (a.scanStatus ?? "pending") as UploadScanState;
          return (
            <p key={`wait-${a.id}`} className="text-xs text-muted">
              {post.mine ? (
                <a href={attachmentUrl(post.id, a.id)} className="inline-flex items-center">
                  <UploadScanStatus status={status} viewer="uploader" />
                </a>
              ) : (
                <UploadScanStatus status={status} viewer="reader" />
              )}
            </p>
          );
        })}
        {post.mine ? failed.map((a) => (
          <p key={`failed-${a.id}`} className="text-xs text-muted">
            <UploadScanStatus status="failed" />
          </p>
        )) : null}
      </>
    );
    if (images.length > 0 || docs.length > 0 || waiting.length > 0 || failed.length > 0) {
      return (
        <>
          {images.length > 0 ? <PostImages postId={post.id} images={images} title={post.title} /> : null}
          {docs.length > 0 ? <FileCount count={docs.length} /> : null}
          {showInlineAttachments ? (
            <AttachmentList postId={post.id} files={docs} isAuthor={post.mine === true} />
          ) : null}
          {images.length === 0 && docs.length === 0 && list.length > 0 ? <FileCount count={list.length} /> : null}
          {!showInlineAttachments ? notices : null}
        </>
      );
    }
  }

  if (pictures.length > 0) return <PostImages postId={post.id} images={pictures} title={post.title} />;

  // No list from an older server, or nothing displayable in it: the cover
  // picture and a file count, as before.
  const count = post.attachmentCount ?? 0;
  if (post.coverId) {
    return (
      <>
        <PostImages postId={post.id} images={[{ id: post.coverId, fileName: "Cover picture" }]} title={post.title} />
        {count > 1 ? <FileCount count={count} /> : null}
      </>
    );
  }
  if (count > 0) {
    return <FileCount count={count} />;
  }
  return null;
}
