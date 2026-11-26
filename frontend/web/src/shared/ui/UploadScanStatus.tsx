import type { ReactNode } from "react";

export type UploadScanState = "pending" | "clean" | "infected" | "failed" | "stalled";

type Viewer = "uploader" | "reader";

const LABELS: Record<UploadScanState, { uploader: string; reader: string }> = {
  pending: { uploader: "Uploading…", reader: "Loading…" },
  stalled: { uploader: "Uploading…", reader: "Loading…" },
  clean: { uploader: "Uploaded", reader: "Uploaded" },
  infected: {
    uploader: "Couldn't upload this file. Try another one.",
    reader: "Couldn't upload this file. Try another one.",
  },
  failed: { uploader: "Upload failed. Try again.", reader: "Upload failed. Try again." },
};

export function uploadScanLabel(status: UploadScanState, viewer: Viewer = "uploader"): string {
  return LABELS[status][viewer];
}

export function isUploadScanPending(status: UploadScanState): boolean {
  return status === "pending" || status === "stalled";
}

function Spinner() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none"
      fill="none"
    >
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2" />
      <path d="M14 8a6 6 0 0 0-6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function UploadScanStatus({
  status,
  viewer = "uploader",
  showClean = true,
  note,
  className = "",
}: {
  status: UploadScanState;
  viewer?: Viewer;
  /** When false, clean renders nothing (file shown normally). */
  showClean?: boolean;
  /** Extra plain text shown after the label (same status message). */
  note?: string;
  className?: string;
}): ReactNode {
  if (status === "clean" && !showClean) return null;
  const label = uploadScanLabel(status, viewer);
  const pending = isUploadScanPending(status);
  const tone =
    status === "infected" || status === "failed"
      ? "text-rose-600"
      : status === "clean"
        ? "text-emerald-600"
        : "text-slate-500";

  return (
    <span
      role="status"
      aria-live="polite"
      className={`inline-flex items-center gap-1.5 text-xs font-medium ${tone} ${className}`.trim()}
    >
      {pending ? <Spinner /> : null}
      <span>{note ? `${label} ${note}` : label}</span>
    </span>
  );
}
