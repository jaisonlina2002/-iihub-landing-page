"use client";

import { useEffect, useRef, useState } from "react";

import { fetchPublishedPosts } from "@/features/profile/api/activity";
import type { ProfileSetupData } from "@/features/profile/api/profileSetup";
import {
  RESUME_TEMPLATES,
  buildResumeData,
  renderResumePdf,
  type I2hubPost,
  resumeFileName,
  type ResumeTemplateId,
} from "@/features/profile/resumePdf";

import Glyph from "../../../shared/ui/Glyph";
import { ICON } from "../../../shared/ui/icons";
import ResumeTemplatePreview from "./ResumeTemplatePreview";

/**
 * Export on My Profile, in three steps: choose a template, wait while the PDF
 * is made, then download it. The PDF is built in the browser, so the wait is
 * short; it is held for a moment anyway so the person can see something is
 * being prepared instead of a flash.
 */

type Step =
  | { name: "choose" }
  | { name: "preparing"; template: ResumeTemplateId }
  | { name: "ready"; template: ResumeTemplateId; url: string; fileName: string }
  | { name: "failed"; template: ResumeTemplateId };

/** What the waiting screen says, one line after another. */
const PREPARING_LINES = [
  "Gathering your profile…",
  "Laying out your experience and education…",
  "Polishing the final touches…",
];
const LINE_EVERY_MS = 900;
/** Shortest the waiting screen stays up, so it never just flashes. */
export const MIN_PREPARING_MS = LINE_EVERY_MS * PREPARING_LINES.length;

/** The posts offered for the "Posted on I2HUB" section: not asked for yet, being read, read, or unreadable. */
type PostsState = { status: "idle" } | { status: "loading" } | { status: "ready"; posts: I2hubPost[] } | { status: "error" };

const STAGES = ["Template", "Prepare", "Download"] as const;

function Stages({ current }: { current: number }) {
  return (
    <ol aria-label="Steps" className="mb-5 flex items-center gap-2 text-xs font-semibold">
      {STAGES.map((label, i) => {
        const done = i < current;
        const on = i === current;
        return (
          <li key={label} aria-current={on ? "step" : undefined} className="flex flex-1 items-center gap-2">
            <span
              aria-hidden="true"
              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                done ? "bg-emerald-600 text-white" : on ? "bg-[#0F172A] text-white" : "bg-slate-100 text-slate-500"
              }`}
            >
              {done ? "✓" : i + 1}
            </span>
            <span className={on ? "text-[#0F172A]" : done ? "text-emerald-700" : "text-muted"}>{label}</span>
            {i < STAGES.length - 1 ? <span aria-hidden="true" className={`h-px flex-1 ${done ? "bg-emerald-300" : "bg-slate-200"}`} /> : null}
          </li>
        );
      })}
    </ol>
  );
}

export default function ExportResumeDialog({
  me,
  fullName,
  onClose,
}: {
  me: ProfileSetupData;
  fullName: string;
  onClose: () => void;
}) {
  const [step, setStep] = useState<Step>({ name: "choose" });
  const [picked, setPicked] = useState<ResumeTemplateId>("classic");
  const [line, setLine] = useState(0);
  const urlRef = useRef<string | null>(null);
  // "Add from I2HUB": the person's own published posts, read only when they ask for them.
  const [includePosts, setIncludePosts] = useState(false);
  const [postsState, setPostsState] = useState<PostsState>({ status: "idle" });
  // What goes into the PDF is fixed when "Create PDF" is pressed.
  const extraPosts = useRef<I2hubPost[]>([]);

  // Let go of the made file when the dialog closes.
  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    [],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function togglePosts(on: boolean) {
    setIncludePosts(on);
    if (!on || postsState.status === "ready" || postsState.status === "loading") return;
    setPostsState({ status: "loading" });
    const list = await fetchPublishedPosts(10);
    if (list === null) {
      setPostsState({ status: "error" });
      setIncludePosts(false);
    } else {
      setPostsState({ status: "ready", posts: list });
      if (list.length === 0) setIncludePosts(false);
    }
  }

  function startExport(template: ResumeTemplateId) {
    extraPosts.current = includePosts && postsState.status === "ready" ? postsState.posts : [];
    setStep({ name: "preparing", template });
  }

  // While preparing: rotate the message and make the PDF.
  const preparing = step.name === "preparing" ? step.template : null;
  useEffect(() => {
    if (!preparing) return;
    let cancelled = false;
    setLine(0);
    const rotate = window.setInterval(() => setLine((n) => Math.min(n + 1, PREPARING_LINES.length - 1)), LINE_EVERY_MS);
    const hold = new Promise<void>((resolve) => window.setTimeout(resolve, MIN_PREPARING_MS));
    (async () => {
      try {
        const [blob] = await Promise.all([renderResumePdf(buildResumeData(me, fullName, extraPosts.current), preparing), hold]);
        if (cancelled) return;
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        const url = URL.createObjectURL(blob);
        urlRef.current = url;
        setStep({ name: "ready", template: preparing, url, fileName: resumeFileName(me.username, preparing) });
      } catch {
        if (!cancelled) setStep({ name: "failed", template: preparing });
      }
    })();
    return () => {
      cancelled = true;
      window.clearInterval(rotate);
    };
  }, [preparing, me, fullName]);

  const templateName = (id: ResumeTemplateId) => RESUME_TEMPLATES.find((t) => t.id === id)?.name ?? id;
  const quiet =
    "min-h-[40px] cursor-pointer rounded-xl border border-slate-300 px-4 text-sm font-bold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600";
  const solid =
    "inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#0F172A] px-5 text-sm font-bold text-white hover:bg-[#1E1B4B] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600";

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
      <div role="dialog" aria-modal="true" aria-label="Export profile as PDF" className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 px-6 pb-2 pt-5">
          <div>
            <h2 className="text-lg font-extrabold text-[#0F172A]">Export as PDF</h2>
            <p className="text-xs text-slate-500">A resume made from your profile. Email and phone are never included.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-5 pt-3">
          {step.name === "choose" ? (
            <div>
              <Stages current={0} />
              <div role="radiogroup" aria-label="Template" className="grid grid-cols-3 gap-3">
                {RESUME_TEMPLATES.map((t) => {
                  const on = picked === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setPicked(t.id)}
                      className={`group relative flex cursor-pointer flex-col gap-2 rounded-xl p-2 text-left ring-1 transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${
                        on ? "bg-indigo-50/60 ring-2 ring-indigo-600" : "ring-slate-200 hover:ring-indigo-300"
                      }`}
                    >
                      <ResumeTemplatePreview id={t.id} />
                      <span className="flex items-center justify-between px-0.5">
                        <span className="text-sm font-bold text-[#0F172A]">{t.name}</span>
                        <span
                          aria-hidden="true"
                          className={`flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-bold ${on ? "bg-indigo-600 text-white" : "border border-slate-300 text-transparent"}`}
                        >
                          ✓
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-3 text-xs text-slate-600">
                <span className="font-bold text-[#0F172A]">{templateName(picked)}: </span>
                {RESUME_TEMPLATES.find((t) => t.id === picked)?.blurb}
              </p>
              <fieldset className="mt-5 space-y-2 border-t border-slate-100 pt-4">
                <legend className="mb-1 text-xs font-extrabold uppercase tracking-wider text-[#0F172A]">Add from I2HUB <span className="font-medium normal-case tracking-normal text-muted">(optional)</span></legend>
                <label className="flex cursor-pointer items-start gap-2.5 rounded-lg px-1 py-1 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={includePosts}
                    disabled={postsState.status === "loading"}
                    onChange={(e) => void togglePosts(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-indigo-600"
                  />
                  <span>
                    <span className="font-semibold">Projects and posts I published</span>
                    <span className="block text-xs text-slate-500">
                      {postsState.status === "loading"
                        ? "Reading your posts…"
                        : postsState.status === "error"
                          ? "Your posts could not be read. Try again."
                          : postsState.status === "ready" && postsState.posts.length === 0
                            ? "You have not published any posts yet."
                            : postsState.status === "ready"
                              ? `Your ${postsState.posts.length} newest published post${postsState.posts.length === 1 ? "" : "s"}, as one section.`
                              : "Your newest published posts, as one section."}
                    </span>
                  </span>
                </label>
                {["Endorsements", "Mentor appreciation"].map((label) => (
                  <label key={label} className="flex items-start gap-2.5 rounded-lg px-1 py-1 text-sm text-muted">
                    <input type="checkbox" disabled className="mt-0.5 h-4 w-4 rounded border-slate-300" />
                    <span>
                      <span className="font-semibold">{label}</span>
                      <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold uppercase text-slate-500">Coming soon</span>
                    </span>
                  </label>
                ))}
              </fieldset>
              <p className="mt-3 text-xs text-muted">Letters outside the Latin alphabet cannot be printed in a PDF yet and show as “?”.</p>
            </div>
          ) : step.name === "preparing" ? (
            <div>
              <Stages current={1} />
              <div role="status" aria-live="polite" className="flex flex-col items-center gap-3 py-8 text-center">
                <div className="w-24 opacity-90">
                  <ResumeTemplatePreview id={step.template} />
                </div>
                <p className="text-sm font-semibold text-[#0F172A]">Preparing your {templateName(step.template)} resume</p>
                <p className="text-sm text-slate-600">{PREPARING_LINES[line]}</p>
                <div aria-hidden="true" className="h-1.5 w-48 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-indigo-600 transition-all duration-700" style={{ width: `${((line + 1) / PREPARING_LINES.length) * 100}%` }} />
                </div>
              </div>
            </div>
          ) : step.name === "ready" ? (
            <div>
              <Stages current={2} />
              <div className="flex items-center gap-5 rounded-xl bg-slate-50 p-4">
                <div className="relative w-24 shrink-0">
                  <ResumeTemplatePreview id={step.template} />
                  <span aria-hidden="true" className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600 text-white shadow">
                    <Glyph d="M5 13l4 4L19 7" className="h-3.5 w-3.5" />
                  </span>
                </div>
                <div className="min-w-0">
                  <p className="text-base font-extrabold text-[#0F172A]">Your resume is ready</p>
                  <p className="text-sm text-slate-600">{templateName(step.template)} template</p>
                  <p className="mt-1.5 truncate font-mono text-xs text-slate-500">{step.fileName}</p>
                </div>
              </div>
            </div>
          ) : (
            <div>
              <Stages current={1} />
              <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
                We could not make the PDF. Try again, or pick another template.
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 px-6 py-3.5">
          {step.name === "choose" ? (
            <>
              <button type="button" onClick={onClose} className={quiet}>Cancel</button>
              <button type="button" onClick={() => startExport(picked)} className={solid}>Create PDF</button>
            </>
          ) : step.name === "preparing" ? (
            <button type="button" disabled className={`${solid} cursor-wait opacity-50`}>Preparing…</button>
          ) : step.name === "ready" ? (
            <>
              <button type="button" onClick={() => setStep({ name: "choose" })} className={quiet}>Change template</button>
              <a href={step.url} target="_blank" rel="noopener noreferrer" className={quiet + " inline-flex items-center"}>
                Preview
              </a>
              <a href={step.url} download={step.fileName} className={solid}>
                <Glyph d={ICON.download} className="h-4 w-4" />
                Download PDF
              </a>
            </>
          ) : (
            <>
              <button type="button" onClick={() => setStep({ name: "choose" })} className={quiet}>Back</button>
              <button type="button" onClick={() => startExport(step.template)} className={solid}>Try again</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
