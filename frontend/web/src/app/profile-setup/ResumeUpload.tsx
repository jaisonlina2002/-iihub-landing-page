"use client";

import { useRef, useState, type DragEvent } from "react";
import Link from "next/link";
import { RESUME_DOWNLOAD_URL, type StoredResume } from "@/features/profile/api/profileSetup";
import { displayMessage } from "@shared/api/user-message";
import { RESUME_ACCEPT, validateResumeFile } from "@/features/profile/resume";
import ResumeUploadStatus, { isUploadBusy, type ResumeUploadStage } from "@/features/profile/components/ResumeUploadStatus";

export interface ResumeOutcome {
  /** What the upload changed on the saved profile, as a sentence. */
  summary: string;
}

interface ResumeUploadProps {
  /**
   * Uploads the file; the server saves what it contains to the profile and the
   * form reloads from it. Calls `onUploaded` when the bytes are sent. Resolves
   * with what changed, or throws an Error whose message is safe to show.
   */
  onFile: (file: File, options: { onUploaded: () => void }) => Promise<ResumeOutcome>;
  /** The resume the server is keeping, if any. */
  stored: StoredResume | null;
  onRemove: () => Promise<void>;
}

/**
 * "Fill it from your resume": the first thing on the first step, because it
 * can complete most of the profile in one go. Drag a file in, or choose one.
 * Details hidden from the profile are listed in a separate review panel.
 */
export default function ResumeUpload({
  onFile,
  stored,
  onRemove,
}: ResumeUploadProps) {
  const input = useRef<HTMLInputElement>(null);
  const readingRef = useRef(false);
  const lastFile = useRef<File | null>(null);
  const [stage, setStage] = useState<ResumeUploadStage>({ kind: "idle" });
  const [dragging, setDragging] = useState(false);

  async function handle(file: File | undefined) {
    if (!file || readingRef.current) return;
    readingRef.current = true;
    lastFile.current = file;
    setStage({ kind: "uploading", name: file.name });
    try {
      const problem = await validateResumeFile(file);
      if (problem) {
        setStage({ kind: "error", message: problem, canRetry: false });
        return;
      }
      const outcome = await onFile(file, {
        onUploaded: () => setStage({ kind: "reading", name: file.name }),
      });
      setStage({ kind: "success", name: file.name, summary: outcome.summary });
    } catch (error) {
      setStage({
        kind: "error",
        message: displayMessage(error, "We could not read that file. Please try again."),
        canRetry: true,
      });
    } finally {
      readingRef.current = false;
      // Lets the same file be chosen again.
      if (input.current) input.current.value = "";
    }
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    void handle(event.dataTransfer.files?.[0]);
  }

  async function remove() {
    try {
      await onRemove();
      setStage({ kind: "idle" });
    } catch (error) {
      setStage({
        kind: "error",
        message: displayMessage(error, "We could not remove that file."),
        canRetry: false,
      });
    }
  }

  const reading = isUploadBusy(stage);

  return (
    <section
      aria-label="Fill from your resume"
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={`rounded-2xl border-2 border-dashed p-4 transition-colors ${
        dragging
          ? "border-brand-navy bg-brand-mist"
          : "border-brand-navy/25 bg-gradient-to-br from-brand-mist to-white"
      }`}
    >
      <div className="flex flex-wrap items-center gap-4">
        <span
          aria-hidden="true"
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-navy text-white shadow-md shadow-brand-navy/25"
        >
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="currentColor">
            <path d="M6 2h8l6 6v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm7 1.5V9h5.5L13 3.5zM12 11l4 4h-3v4h-2v-4H8l4-4z" />
          </svg>
        </span>

        <div className="min-w-[10rem] flex-[1_1_12rem]">
          <p className="font-heading text-sm font-bold text-slate-900">
            Fill your profile from your resume
          </p>
          <p className="text-xs text-slate-600">
            Upload a PDF or Word (.docx) file, up to 5 MB. Your education,
            work, skills and more are added to your profile.
          </p>
        </div>

        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={reading}
          className="flex h-10 items-center gap-2 rounded-xl bg-brand-navy px-4 text-sm font-semibold text-white shadow-md shadow-brand-navy/25 transition hover:bg-brand-ink focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 disabled:cursor-wait disabled:opacity-70"
        >
          {reading ? (
            <>
              <svg
                className="h-4 w-4 animate-spin"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
                <circle
                  className="opacity-25"
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="4"
                />
                <path
                  className="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8v8H4z"
                />
              </svg>
              {stage.kind === "reading" ? "Reading…" : "Uploading…"}
            </>
          ) : stage.kind === "success" || stored ? (
            "Replace resume"
          ) : (
            "Upload resume"
          )}
        </button>

        <input
          ref={input}
          type="file"
          accept={RESUME_ACCEPT}
          className="sr-only"
          tabIndex={-1}
          aria-label="Upload your resume"
          disabled={reading}
          onChange={(event) => void handle(event.target.files?.[0])}
        />
      </div>

      <div className="mt-3">
        <ResumeUploadStatus
          stage={stage}
          onRetry={() => void handle(lastFile.current ?? undefined)}
          onDismiss={() => setStage({ kind: "idle" })}
        />
      </div>

      {stored ? (
        <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-700">
          <span className="min-w-0 truncate font-semibold">
            Saved: {stored.fileName}
          </span>
          {stored.scanStatus && stored.scanStatus !== "clean" ? (
            <span className={stored.scanStatus === "pending" ? "text-slate-500" : "text-rose-600"}>
              {stored.scanStatus === "infected"
                ? "Failed the virus check. Upload another file."
                : stored.scanStatus === "failed"
                  ? "Could not be checked. Upload it again."
                  : "Checking for viruses…"}
            </span>
          ) : (
            <a
              href={RESUME_DOWNLOAD_URL}
              className="font-semibold text-brand-navy underline-offset-2 hover:underline"
            >
              Download
            </a>
          )}
          <button
            type="button"
            onClick={() => void remove()}
            disabled={reading}
            className="font-semibold text-rose-600 underline-offset-2 hover:underline"
          >
            Remove
          </button>
        </p>
      ) : null}

      <p className="mt-2 text-xs text-slate-500">
        Only you can download or remove the file. We use it to update the profile
        fields it contains; anything hidden is listed in your private review
        panel and is never deleted without your confirmation. Those fields follow
        your profile privacy setting and you can edit them in any step.{" "}
        <Link href="/privacy" className="font-semibold text-brand-navy underline-offset-2 hover:underline">
          Privacy notice
        </Link>
        .
      </p>
    </section>
  );
}
