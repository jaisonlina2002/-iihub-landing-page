"use client";

import { useRef, useState, type DragEvent } from "react";
import { RESUME_DOWNLOAD_URL, type StoredResume } from "@/features/profile/api/profileSetup";
import { displayMessage } from "@shared/api/user-message";
import { RESUME_ACCEPT, validateResumeFile } from "@/features/profile/resume";

export interface ResumeOutcome {
  /** What was filled, as a sentence fragment ("2 jobs, 8 skills"). */
  summary: string;
  /** How many things were filled; 0 means nothing new was found. */
  total: number;
}

interface ResumeUploadProps {
  /**
   * Reads the file and fills the form. Resolves with what changed, or throws
   * an Error whose message is safe to show to the person.
   */
  onFile: (file: File) => Promise<ResumeOutcome>;
  /** The resume the server is keeping, if any. */
  stored: StoredResume | null;
  onRemove: () => Promise<void>;
}

type State =
  | { kind: "idle" }
  | { kind: "validating"; name: string }
  | { kind: "reading"; name: string }
  | { kind: "done"; name: string; outcome: ResumeOutcome }
  | { kind: "error"; message: string };

/**
 * "Fill it from your resume": the first thing on the first step, because it
 * can complete most of the profile in one go. Drag a file in, or choose one.
 * It only suggests; the person reviews every step and nothing is saved until
 * they continue.
 */
export default function ResumeUpload({
  onFile,
  stored,
  onRemove,
}: ResumeUploadProps) {
  const input = useRef<HTMLInputElement>(null);
  const readingRef = useRef(false);
  const [state, setState] = useState<State>({ kind: "idle" });
  const [dragging, setDragging] = useState(false);

  async function handle(file: File | undefined) {
    if (!file || readingRef.current) return;

    readingRef.current = true;
    setState({ kind: "validating", name: file.name });
    try {
      const problem = await validateResumeFile(file);
      if (problem) {
        setState({ kind: "error", message: problem });
        return;
      }
      setState({ kind: "reading", name: file.name });
      const outcome = await onFile(file);
      setState({ kind: "done", name: file.name, outcome });
    } catch (error) {
      setState({
        kind: "error",
        message:
          displayMessage(error, "We could not read that file. Please try again."),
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
      setState({ kind: "idle" });
    } catch (error) {
      setState({
        kind: "error",
        message:
          displayMessage(error, "We could not remove that file."),
      });
    }
  }

  const reading = state.kind === "reading" || state.kind === "validating";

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
            Upload a Word file to suggest education, work, skills and
            more. PDF uploads are temporarily unavailable.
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
              {state.kind === "validating" ? "Validating…" : "Reading…"}
            </>
          ) : state.kind === "done" || stored ? (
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

      <div aria-live="polite">
        {state.kind === "reading" || state.kind === "validating" ? (
          <p className="mt-3 text-xs font-medium text-slate-600">
            {state.kind === "validating" ? "Checking" : "Uploading and reading"} {state.name}…
          </p>
        ) : null}

        {state.kind === "done" && state.outcome.total > 0 ? (
          <p
            role="status"
            className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800"
          >
            Filled in from {state.name}: {state.outcome.summary}. Please check
            each step. Nothing is saved until you continue.
          </p>
        ) : null}

        {state.kind === "done" && state.outcome.total === 0 ? (
          <p
            role="status"
            className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800"
          >
            We could not read any profile details from {state.name}, so
            your existing profile details were not changed. Review each step
            before continuing.
          </p>
        ) : null}

        {state.kind === "error" ? (
          <p
            role="alert"
            className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
          >
            {state.message}
          </p>
        ) : null}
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
        Your resume is saved to your profile. Only you can see or remove it.
        We also read it to fill this form.
      </p>
    </section>
  );
}
