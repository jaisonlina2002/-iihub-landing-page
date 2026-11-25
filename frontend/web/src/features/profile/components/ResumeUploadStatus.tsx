"use client";

import Glyph from "../../../shared/ui/Glyph";
import { ICON } from "../../../shared/ui/icons";

/**
 * Where a resume upload is, shown the same way on the profile's Resume card and
 * on the profile setup screen:
 *
 *   uploading -> reading -> success   (or error, with Retry)
 *
 * "Reading" starts when the last byte has been sent, so the stages follow the
 * request, not a timer. There is no percentage: reading a resume has no
 * measurable progress, and a made-up number would mislead.
 */
export type ResumeUploadStage =
  | { kind: "idle" }
  | { kind: "uploading"; name: string }
  | { kind: "reading"; name: string }
  | { kind: "success"; name: string; summary: string }
  | { kind: "error"; message: string; canRetry: boolean };

export const isUploadBusy = (stage: ResumeUploadStage) => stage.kind === "uploading" || stage.kind === "reading";

const STEPS = ["Upload", "Read", "Update profile"] as const;

export default function ResumeUploadStatus({
  stage,
  onRetry,
  onDismiss,
}: {
  stage: ResumeUploadStage;
  onRetry?: () => void;
  onDismiss?: () => void;
}) {
  if (stage.kind === "idle") return null;

  if (stage.kind === "error") {
    return (
      <div role="alert" className="motion-reveal flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700">
        <Glyph d="M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" className="mt-0.5 h-4 w-4 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{stage.message}</p>
          <div className="mt-1.5 flex gap-3 text-xs font-bold">
            {stage.canRetry && onRetry ? (
              <button type="button" onClick={onRetry} className="cursor-pointer text-rose-700 underline-offset-2 hover:underline">
                Retry
              </button>
            ) : null}
            {onDismiss ? (
              <button type="button" onClick={onDismiss} className="cursor-pointer text-rose-600/80 hover:text-rose-800">
                Dismiss
              </button>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  if (stage.kind === "success") {
    return (
      <div role="status" aria-live="polite" className="motion-state flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-3">
        <span aria-hidden="true" className="badge-pop flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white shadow-sm shadow-emerald-600/30">
          <Glyph d="M5 13l4 4L19 7" className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-extrabold text-emerald-900">Resume uploaded successfully!</p>
          <p className="text-xs font-medium text-emerald-800">Your profile has been updated.</p>
          {stage.summary ? <p className="mt-1 text-xs text-emerald-700">{stage.summary}</p> : null}
        </div>
        {onDismiss ? (
          <button type="button" onClick={onDismiss} aria-label="Dismiss" className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-emerald-700 hover:bg-emerald-100">
            <Glyph d="M6 6l12 12M18 6L6 18" className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>
    );
  }

  const reading = stage.kind === "reading";
  const current = reading ? 1 : 0;
  return (
    <div role="status" aria-live="polite" aria-busy="true" className="motion-reveal rounded-xl border border-indigo-100 bg-indigo-50/60 px-3 py-3">
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-indigo-600 shadow-sm">
          <Glyph d={reading ? ICON.file : ICON.upload} className="h-5 w-5" />
          <span className="absolute -right-1 -top-1 h-3 w-3 animate-ping rounded-full bg-indigo-400/70 motion-reduce:animate-none" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-[#0F172A]">{reading ? "Reading your resume..." : "Uploading your resume..."}</p>
          <p className="truncate text-xs text-slate-600">
            {reading ? "Extracting education, experience, projects and skills." : stage.name}
          </p>
        </div>
      </div>
      <div aria-hidden="true" className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-indigo-100">
        <div className="resume-progress h-full w-2/5 rounded-full bg-indigo-600" />
      </div>
      <ol aria-label="Steps" className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-semibold">
        {STEPS.map((label, index) => (
          <li key={label} aria-current={index === current ? "step" : undefined} className={index < current ? "text-emerald-700" : index === current ? "text-indigo-700" : "text-slate-400"}>
            {index < current ? "✓ " : ""}{label}
          </li>
        ))}
      </ol>
    </div>
  );
}
