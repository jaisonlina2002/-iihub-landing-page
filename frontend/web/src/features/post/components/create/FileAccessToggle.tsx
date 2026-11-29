"use client";

import Link from "next/link";
import { useId, useState } from "react";

import { getErrorMessage } from "@/shared/api-client/client";
import { setAttachmentAccess, type AttachmentAccess } from "@/features/post/api/document-access";

/**
 * The author's switch for one uploaded file: open to every reader of the
 * post, or shared only with people they approve. Saves at once; a failure
 * puts the switch back and says why.
 */
export default function FileAccessToggle({
  postId,
  attachmentId,
  fileName,
  access,
  onChange,
}: {
  postId: string;
  attachmentId: string;
  fileName: string;
  access: AttachmentAccess;
  onChange: (access: AttachmentAccess) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hintId = useId();
  const switchId = useId();
  const onRequest = access === "on_request";

  async function toggle() {
    const next: AttachmentAccess = onRequest ? "open" : "on_request";
    setSaving(true);
    setError(null);
    onChange(next);
    try {
      onChange(await setAttachmentAccess(postId, attachmentId, next));
    } catch (err) {
      onChange(access);
      setError(getErrorMessage(err) || "That setting was not saved. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-1.5 flex flex-col gap-0.5">
      <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
        <button
          id={switchId}
          type="button"
          role="switch"
          aria-checked={onRequest}
          aria-describedby={hintId}
          aria-label={`Share ${fileName} only on request`}
          disabled={saving}
          onClick={() => void toggle()}
          className="relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/30 disabled:opacity-60"
        >
          <span
            className={`flex h-5 w-9 items-center rounded-full transition-colors duration-200 ${
              onRequest ? "bg-primary" : "bg-slate-300"
            }`}
          >
            <span
              aria-hidden="true"
              className={`relative h-4 w-4 rounded-full bg-white shadow transition-all duration-200 ${
                onRequest ? "left-[18px]" : "left-0.5"
              }`}
            />
          </span>
        </button>
        <label htmlFor={switchId} className="cursor-pointer">Share on request only</label>
      </div>
      <p id={hintId} className="text-[11px] leading-4 text-slate-500">
        {onRequest
          ? "Readers must ask you first. Approved readers get a 30-minute link, and a PDF carries their @username as a watermark. "
          : "Every reader of the post can download it. "}
        <Link href="/document-requests" className="font-semibold text-primary hover:underline">
          File requests
        </Link>
      </p>
      {error ? (
        <p role="alert" className="text-xs font-medium text-rose-600">
          {error}
        </p>
      ) : null}
    </div>
  );
}
