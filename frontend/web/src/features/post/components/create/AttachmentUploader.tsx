"use client";

import { useEffect, useRef, useState } from "react";
import { getErrorMessage } from "@/shared/api-client/client";
import { UploadScanStatus } from "@/shared/ui/UploadScanStatus";
import { attachmentUrl } from "@/features/feed/api/feed";
import FileAccessToggle from "./FileAccessToggle";
import { documentKindOf, extractDocumentText } from "@/features/post/autofill/extract-document";
import {
  isNetworkFailure,
  listPostAttachments,
  removePostAttachment,
  uploadPostAttachment,
  type PostAttachment,
} from "@/features/post/api/post-attachments";

/**
 * PST-03 attachment uploader: picks files, checks them against the
 * TC_POST_007 rules (allowlist + 50 MB) before a byte leaves the browser,
 * and shows one of queued / uploading (progress) / uploaded / failed per
 * file. Uploads target a post that already exists on the server — the page
 * passes the id from the PST-05 draft response. Files picked before the
 * first save wait as "queued" and start uploading the moment that id
 * arrives; nothing pretends to be stored.
 *
 * Resuming a draft (`?draft=<id>`) hands the same id over, so the uploader
 * also asks the server what that post already holds and shows those
 * attachments first — a resumed draft carries its references, not just its
 * text. Removing a stored row deletes it on the server; a local-only hide
 * would lie about what exists.
 *
 * Picking a PDF, a DOCX or an image (flyer / poster) also reads its text in
 * the browser — pdf.js, mammoth or OCR, each imported only when needed — and
 * hands it to the page through `onDocumentText`, which auto-fills the form.
 * The row shows "Reading…", then whether text was found. A file that cannot
 * be read just fills nothing; the upload itself is never affected.
 */

/** Mirror of attachment-policy.ts (the server stays the authority). */
const ALLOWED = [".pdf", ".docx", ".pptx", ".xlsx", ".csv", ".png", ".jpg", ".jpeg", ".zip"];
const MAX_BYTES = 50 * 1024 * 1024;
const ACCEPT = ALLOWED.join(",");

type ItemStatus = "queued" | "uploading" | "done" | "failed";

/* Scan status copy lives in shared/ui/UploadScanStatus - no virus/scan wording. */

interface Item {
  id: string;
  /** Picked files carry their bytes; rows restored from the server do not. */
  file?: File;
  name: string;
  size: number;
  status: ItemStatus;
  progress: number;
  message?: string;
  /** Set once an upload has been attempted: a row that failed the local
   *  allowlist check never sent anything, so "Retry" would be a lie. */
  attempted?: boolean;
  /** Set when the server holds this file (uploaded now or in an earlier visit). */
  attachment?: PostAttachment;
  /** Reading the file's text for auto-fill. */
  reading?: "busy" | "found" | "none" | "failed";
}

function checkFile(file: File): string | null {
  const lower = file.name.toLowerCase();
  if (!ALLOWED.some((ext) => lower.endsWith(ext))) {
    return "That file type is not allowed. Use PDF, DOCX, PPTX, XLSX, CSV, PNG, JPG or ZIP.";
  }
  if (file.size === 0) return "That file is empty.";
  if (file.size > MAX_BYTES) return "Files can be up to 50 MB.";
  return null;
}

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

let seq = 0;

const isImageName = (name: string) => /\.(png|jpe?g)$/i.test(name);

/**
 * One upload button for every file; the row tells the kinds apart: a picture
 * shows its own thumbnail (it goes into the post as an image), anything else
 * a document badge (it goes into the post as a document card).
 */
function FileThumb({ item, postId }: { item: Item; postId: string | null }) {
  const [preview, setPreview] = useState<string | null>(null);
  const picture = isImageName(item.name);
  useEffect(() => {
    if (!picture || !item.file || typeof URL.createObjectURL !== "function") return;
    const url = URL.createObjectURL(item.file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [picture, item.file]);
  const src = preview ?? (picture && item.attachment && postId ? attachmentUrl(postId, item.attachment.id) : null);
  if (picture && src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img loading="lazy" decoding="async" src={src} alt="" data-testid="upload-thumb" className="h-10 w-10 shrink-0 rounded-lg object-cover" />;
  }
  const ext = (item.name.split(".").pop() ?? "").slice(0, 4).toUpperCase() || "FILE";
  return (
    <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-[10px] font-bold text-slate-600 shadow-sm">
      {picture ? "IMG" : ext}
    </span>
  );
}

export default function AttachmentUploader({
  postId,
  onDocumentText,
  onAttachmentsChange,
  compact = false,
  allowOnRequest = true,
}: {
  postId: string | null;
  /** The text read from a picked PDF / DOCX / image, so the page can auto-fill the form. */
  onDocumentText?: (extractedText: string, fileName: string) => void;
  /** Notifies the parent of the currently saved image attachments (for public-preview selection). */
  onAttachmentsChange?: (attachments: PostAttachment[]) => void;
  /** Compact form: just a label, Choose files and the queued file rows, for the card header. */
  compact?: boolean;
  /** Documents may be shared on request (project, research and startup posts). Never images. */
  allowOnRequest?: boolean;
}) {
  const [items, setItems] = useState<Item[]>([]);
  // Reading (OCR above all) takes a while: the latest callback is called when
  // it ends, so the page fills against what is on screen then.
  const onText = useRef(onDocumentText);
  useEffect(() => {
    onText.current = onDocumentText;
  });
  const input = useRef<HTMLInputElement>(null);
  // Every queued item is started at most once, against the first id it sees.
  const flushed = useRef<Set<string>>(new Set());
  // A failed list of saved files can be asked again without re-picking anything.
  const [attempt, setAttempt] = useState(0);
  const [listError, setListError] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);

  function update(id: string, patch: Partial<Item>) {
    setItems((list) =>
      list.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  }

  // Files picked while the composer had no draft yet are checked but queued;
  // as soon as PST-05 hands back the post id (after Save draft), they go up.
  useEffect(() => {
    if (!postId) return;
    for (const item of items) {
      if (item.status === "queued" && !flushed.current.has(item.id)) {
        flushed.current.add(item.id);
        void upload(item, postId);
      }
    }
  });

  // The virus check runs on the server after the upload, usually within a few
  // seconds. While any file is still waiting, ask again every 3 seconds (for
  // at most 3 minutes) and show the result.
  const waiting = items.some((item) => item.attachment?.scanStatus === "pending");
  const polls = useRef(0);
  useEffect(() => {
    if (!postId || !waiting) {
      polls.current = 0;
      return;
    }
    if (polls.current >= 60) return;
    const timer = setTimeout(() => {
      polls.current += 1;
      Promise.resolve()
        .then(() => listPostAttachments(postId))
        .then((saved) => {
          if (!Array.isArray(saved)) return;
          const byId = new Map(saved.map((attachment) => [attachment.id, attachment]));
          setItems((current) =>
            current.map((item) => {
              const fresh = item.attachment ? byId.get(item.attachment.id) : undefined;
              return fresh && fresh.scanStatus !== item.attachment?.scanStatus
                ? { ...item, attachment: { ...item.attachment, ...fresh } }
                : item;
            }),
          );
        })
        .catch(() => undefined);
    }, 3000);
    return () => clearTimeout(timer);
  }, [postId, waiting, items]);

  // The post id arriving (fresh save or a resumed ?draft=) also means "show
  // what the server already holds". Seeded by attachment id, so a re-run can
  // never duplicate a row; a failure keeps the form usable with a retry.
  useEffect(() => {
    if (!postId) return;
    let alive = true;
    setListError(null);
    listPostAttachments(postId)
      .then((saved) => {
        if (!alive) return;
        setItems((current) => {
          const have = new Set(current.map((item) => item.id));
          const restored: Item[] = saved
            .filter((attachment) => !have.has(attachment.id))
            .map((attachment) => ({
              id: attachment.id,
              name: attachment.fileName,
              size: attachment.sizeBytes,
              status: "done",
              progress: 100,
              attachment,
            }));
          return [...restored, ...current];
        });
      })
      .catch((error: unknown) => {
        if (alive) {
          setListError(
            getErrorMessage(error) || "Could not load this post's saved attachments.",
          );
        }
      });
    return () => {
      alive = false;
    };
  }, [postId, attempt]);

  // Report saved image attachments to the parent (for public-preview selection).
  useEffect(() => {
    if (!onAttachmentsChange) return;
    const images = items
      .map((i) => i.attachment)
      .filter((a): a is PostAttachment => !!a && /^image\//i.test(a.contentType));
    onAttachmentsChange(images);
  }, [items, onAttachmentsChange]);

  async function upload(item: Item, post: string) {
    if (!item.file) return; // only picked files have bytes to send
    const file = item.file;
    update(item.id, {
      status: "uploading",
      progress: 0,
      message: undefined,
      attempted: true,
    });
    try {
      const attachment = await uploadPostAttachment(post, file, (progress) =>
        update(item.id, { progress }),
      );
      update(item.id, { status: "done", progress: 100, attachment });
    } catch (error) {
      // A connection that dropped says nothing about the file - the lib has
      // already asked the server and retried once before landing here, so the
      // honest message is "reach the server", with a Retry that sends it again.
      // Any other failure keeps the server's own actionable text.
      update(item.id, {
        status: "failed",
        message: isNetworkFailure(error)
          ? "Could not reach the server to save this file. Check your connection, then tap Retry."
          : getErrorMessage(error),
      });
    }
  }

  /** Reads a picked document's text for the page; never blocks or fails the upload. */
  async function readText(id: string, file: File) {
    if (!onText.current || !documentKindOf(file.name)) return;
    update(id, { reading: "busy" });
    try {
      const text = await extractDocumentText(file);
      const found = text.trim() !== "";
      update(id, { reading: found ? "found" : "none" });
      if (found) onText.current?.(text, file.name);
    } catch {
      // Damaged or protected file, or the reader could not load (offline,
      // blocked CDN for OCR): nothing to fill, and the row says so honestly.
      update(id, { reading: "failed" });
    }
  }

  function onPick(list: FileList | null) {
    if (!list) return;
    const added: Item[] = [];
    for (const file of Array.from(list)) {
      const id = `f${++seq}`;
      const problem = checkFile(file);
      added.push({
        id,
        file,
        name: file.name,
        size: file.size,
        status: problem ? "failed" : postId ? "uploading" : "queued",
        progress: 0,
        message: problem ?? undefined,
      });
    }
    setItems((previous) => [...previous, ...added]);
    if (input.current) input.current.value = "";
    if (postId) {
      for (const item of added) {
        if (!item.message) void upload(item, postId);
      }
    }
    for (const item of added) {
      if (!item.message && item.file) void readText(item.id, item.file);
    }
  }

  /** Local rows drop at once; a stored file is deleted on the server first. */
  async function remove(id: string) {
    const target = items.find((item) => item.id === id);
    if (!target) return;
    setRemoveError(null);
    if (target.attachment && postId) {
      try {
        await removePostAttachment(postId, target.attachment.id);
      } catch (error) {
        setRemoveError(getErrorMessage(error) || "Could not remove that attachment.");
        return;
      }
    }
    setItems((list) => list.filter((item) => item.id !== id));
  }

  return (
    <section aria-labelledby="attachments-heading" className="space-y-2">
      {compact ? (
        <h2 id="attachments-heading" className="sr-only">
          Attachments
        </h2>
      ) : (
        <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
          <h2
            id="attachments-heading"
            className="font-heading text-xs font-bold uppercase tracking-wide text-slate-600"
          >
            Attachments
          </h2>
          <span className="text-xs text-slate-500">
            PDF, DOCX, PPTX, XLSX, CSV, PNG, JPG, ZIP · up to 50 MB
          </span>
        </div>
      )}

      <input
        ref={input}
        id="post-files"
        type="file"
        multiple
        accept={ACCEPT}
        className="sr-only peer"
        onChange={(event) => onPick(event.target.files)}
      />
      <label
        htmlFor="post-files"
        className={
          compact
            ? "inline-flex min-h-[32px] cursor-pointer items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-100 peer-focus-visible:ring-4 peer-focus-visible:ring-brand-orange/50"
            : "inline-flex min-h-[40px] cursor-pointer items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-100 peer-focus-visible:ring-4 peer-focus-visible:ring-brand-orange/50"
        }
      >
        Choose files
      </label>
      {postId ? (
        <p role="note" className={compact ? "sr-only" : "text-xs text-slate-500"}>
          Files upload to this post as you add them.
        </p>
      ) : null}

      {listError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700"
        >
          <span>{listError}</span>
          <button
            type="button"
            onClick={() => setAttempt((n) => n + 1)}
            className="shrink-0 cursor-pointer rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-xs font-bold text-rose-700 hover:bg-rose-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-rose-300"
          >
            Try again
          </button>
        </div>
      ) : null}

      {removeError ? (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
          {removeError}
        </p>
      ) : null}

      {items.length === 0 ? null : (
        <ul className={compact ? "grid grid-cols-1 gap-2 sm:grid-cols-2" : "space-y-2"}>
          {items.map((item) => (
            <li
              key={item.id}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <FileThumb item={item} postId={postId} />
                  <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-700">
                    {item.name}
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    {isImageName(item.name) ? "Image" : "Document"} · {formatSize(item.size)}
                    {item.reading === "busy"
                      ? documentKindOf(item.name) === "image"
                        ? " · Reading the image (this can take a few seconds)…"
                        : " · Reading the document…"
                      : item.reading === "found"
                        ? " · Used to fill the form"
                        : item.reading === "none"
                          ? " · No readable text found"
                          : item.reading === "failed"
                            ? " · Could not read this file to fill the form"
                            : ""}
                  </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {item.status === "queued" ? (
                    <span className="text-xs font-semibold text-slate-500">
                      Ready to upload
                    </span>
                  ) : null}
                  {item.status === "uploading" ? (
                    <span className="text-xs font-semibold text-slate-600">
                      {item.progress}%
                    </span>
                  ) : null}
                  {item.status === "failed" ? (
                    <span className="text-xs font-semibold text-rose-600">
                      Failed
                    </span>
                  ) : null}
                  {item.status === "failed" && item.attempted ? (
                    <button
                      type="button"
                      onClick={() => item.file && postId && void upload(item, postId)}
                      className="cursor-pointer rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-xs font-bold text-rose-700 hover:bg-rose-50 focus:outline-none focus-visible:ring-4 focus-visible:ring-rose-300"
                    >
                      Retry
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => void remove(item.id)}
                    aria-label={`Remove ${item.name}`}
                    className="flex h-7 w-7 items-center justify-center rounded-full text-lg leading-none text-muted hover:bg-slate-200 hover:text-slate-600 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40"
                  >
                    ×
                  </button>
                </div>
              </div>

              {item.status === "uploading" ? (
                <div
                  role="progressbar"
                  aria-label={`Upload progress for ${item.name}`}
                  aria-valuenow={item.progress}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200"
                >
                  <div
                    className="h-full rounded-full bg-[#FF9933] transition-all"
                    style={{ width: `${item.progress}%` }}
                  />
                </div>
              ) : null}

              {item.status === "failed" && item.message ? (
                <p role="alert" className="mt-1 text-xs font-medium text-rose-600">
                  {item.message}
                </p>
              ) : null}

              {item.status === "done" && item.attachment ? (
                <div className="mt-1">
                  <UploadScanStatus status={item.attachment.scanStatus ?? "pending"} />
                </div>
              ) : null}

              {item.status === "done" && item.attachment && postId && allowOnRequest && !isImageName(item.name) && (item.attachment.scanStatus === "clean" || item.attachment.scanStatus === "pending" || item.attachment.scanStatus === "stalled") ? (
                <FileAccessToggle
                  postId={postId}
                  attachmentId={item.attachment.id}
                  fileName={item.name}
                  access={item.attachment.access === "on_request" ? "on_request" : "open"}
                  onChange={(access) =>
                    setItems((all) =>
                      all.map((it) =>
                        it.id === item.id && it.attachment ? { ...it, attachment: { ...it.attachment, access } } : it,
                      ),
                    )
                  }
                />
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
