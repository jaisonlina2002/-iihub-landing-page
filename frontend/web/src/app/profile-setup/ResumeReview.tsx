"use client";

import { useEffect, useState } from "react";
import {
  applyResumeReview,
  getResumeReview,
  type ProfileSetupData,
  type ResumeReviewData,
  type ResumeReviewField,
} from "@/features/profile/api/profileSetup";
import { displayMessage } from "@shared/api/user-message";

interface ResumeReviewProps {
  reloadKey?: number;
  onProfileChanged?: (profile: ProfileSetupData) => void;
}

type Selection = {
  education: string[];
  experience: string[];
  fields: ResumeReviewField[];
};

const EMPTY_SELECTION: Selection = { education: [], experience: [], fields: [] };

const FIELD_OPTIONS: ResumeReviewField[] = [
  "about",
  "location",
  "linkedin",
  "portfolio",
  "skills",
  "languages",
  "certifications",
];

function toggle<T>(values: T[], value: T): T[] {
  return values.includes(value) ? values.filter((item) => item !== value) : [...values, value];
}

function yearRange(startYear: number | null, endYear: number | null): string {
  if (!startYear && !endYear) return "";
  if (startYear && endYear) return `${startYear} – ${endYear}`;
  return String(startYear ?? endYear);
}

function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "Empty";
  if (Array.isArray(value)) {
    if (value.every((entry) => typeof entry === "string")) return value.join(", ");
    return value
      .map((entry) => (entry && typeof entry === "object" ? JSON.stringify(entry) : String(entry)))
      .join("; ");
  }
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function reasonText(reason: "legacy" | "earlier_resume"): string {
  return reason === "earlier_resume" ? "From an earlier resume" : "Saved before resume tracking";
}

export default function ResumeReview({ reloadKey = 0, onProfileChanged }: ResumeReviewProps) {
  const [review, setReview] = useState<ResumeReviewData | null>(null);
  const [selection, setSelection] = useState<Selection>(EMPTY_SELECTION);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getResumeReview()
      .then((data) => {
        if (cancelled) return;
        setReview(data);
        setSelection(EMPTY_SELECTION);
        setConfirmDiscard(false);
        setError(null);
      })
      .catch((cause) => {
        if (cancelled) return;
        setError(displayMessage(cause, "Could not load your resume review."));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const count =
    (review?.education.length ?? 0) +
    (review?.experience.length ?? 0) +
    (review?.fields.length ?? 0) +
    (review?.skipped.length ?? 0);
  const selectedCount =
    selection.education.length + selection.experience.length + selection.fields.length;

  async function decide(action: "keep" | "discard", all = false) {
    if (!review || busy) return;
    const decision = all
      ? {
          action,
          educationIds: review.education.map((item) => item.id),
          experienceIds: review.experience.map((item) => item.id),
          fields: review.fields
            .map((item) => item.field)
            .filter((field): field is ResumeReviewField => FIELD_OPTIONS.includes(field)),
        }
      : { action, ...selection };
    if (decision.educationIds?.length === 0 && decision.experienceIds?.length === 0 && decision.fields?.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const result = await applyResumeReview(decision);
      setReview(result.review);
      setSelection(EMPTY_SELECTION);
      setConfirmDiscard(false);
      onProfileChanged?.(result.profile);
    } catch (cause) {
      setError(displayMessage(cause, "Your review could not be saved."));
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <p className="mt-4 text-xs text-slate-500">Checking for hidden resume details…</p>;
  if (error) return <p role="alert" className="mt-4 text-xs font-medium text-rose-600">{error}</p>;
  if (!review || count === 0) return null;

  const allCount =
    review.education.length + review.experience.length + review.fields.length;

  return (
    <section
      aria-label="Resume review"
      className="mt-4 rounded-2xl border border-amber-200 bg-amber-50/70 p-4"
    >
      <h2 className="font-heading text-sm font-bold text-slate-900">Resume review</h2>
      <p className="mt-1 text-xs text-slate-700">
        These details were hidden, not deleted, so the resume could be shown accurately.
        Keep anything you recognise, or delete it explicitly. Nothing is removed until you confirm.
      </p>

      <div className="mt-3 space-y-3">
        {review.education.map((item) => (
          <label key={`edu-${item.id}`} className="flex gap-3 rounded-xl bg-white p-3 text-xs">
            <input
              type="checkbox"
              checked={selection.education.includes(item.id)}
              disabled={busy}
              onChange={() => {
                setSelection((current) => ({ ...current, education: toggle(current.education, item.id) }));
                setConfirmDiscard(false);
              }}
            />
            <span>
              <span className="font-semibold text-slate-900">{item.institution}</span>
              <span className="block text-slate-600">
                {[item.degree, yearRange(item.startYear, item.endYear), item.grade].filter(Boolean).join(" · ")}
              </span>
              <span className="block text-slate-500">Education · {reasonText("legacy")}</span>
            </span>
          </label>
        ))}

        {review.experience.map((item) => (
          <label key={`exp-${item.id}`} className="flex gap-3 rounded-xl bg-white p-3 text-xs">
            <input
              type="checkbox"
              checked={selection.experience.includes(item.id)}
              disabled={busy}
              onChange={() => {
                setSelection((current) => ({ ...current, experience: toggle(current.experience, item.id) }));
                setConfirmDiscard(false);
              }}
            />
            <span>
              <span className="font-semibold text-slate-900">{item.organisation}</span>
              <span className="block text-slate-600">
                {[item.title, yearRange(item.startYear, item.endYear)].filter(Boolean).join(" · ")}
              </span>
              <span className="block text-slate-500">Experience · {reasonText("legacy")}</span>
            </span>
          </label>
        ))}

        {review.fields.map((item) => (
          <label key={`field-${item.field}`} className="flex gap-3 rounded-xl bg-white p-3 text-xs">
            <input
              type="checkbox"
              checked={selection.fields.includes(item.field)}
              disabled={busy}
              onChange={() => {
                setSelection((current) => ({ ...current, fields: toggle(current.fields, item.field) }));
                setConfirmDiscard(false);
              }}
            />
            <span>
              <span className="font-semibold text-slate-900">{item.label}</span>
              <span className="block max-h-24 overflow-y-auto text-slate-600">{displayValue(item.value)}</span>
              <span className="block text-slate-500">{reasonText(item.reason)}</span>
            </span>
          </label>
        ))}

        {review.skipped.map((item) => (
          <div key={`skipped-${item.kind}`} className="rounded-xl bg-white p-3 text-xs">
            <span className="font-semibold text-slate-900">
              {item.kind}: {item.total} not saved
            </span>
            <span className="block text-slate-600">{displayValue(item.values)}</span>
            {item.truncated ? <span className="block text-slate-500">Showing the first entries only.</span> : null}
          </div>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
        <button
          type="button"
          disabled={busy || selectedCount === 0}
          onClick={() => void decide("keep")}
          className="rounded-lg bg-brand-navy px-3 py-2 font-semibold text-white disabled:opacity-50"
        >
          Keep selected
        </button>
        <button
          type="button"
          disabled={busy || allCount === 0}
          onClick={() => void decide("keep", true)}
          className="rounded-lg border border-brand-navy px-3 py-2 font-semibold text-brand-navy disabled:opacity-50"
        >
          Keep all
        </button>
        {!confirmDiscard ? (
          <button
            type="button"
            disabled={busy || selectedCount === 0}
            onClick={() => setConfirmDiscard(true)}
            className="font-semibold text-rose-600 underline-offset-2 hover:underline disabled:opacity-50"
          >
            Delete selected…
          </button>
        ) : (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => void decide("discard")}
              className="rounded-lg bg-rose-600 px-3 py-2 font-semibold text-white disabled:opacity-50"
            >
              Yes, delete {selectedCount}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmDiscard(false)}
              className="font-semibold text-slate-600 underline-offset-2 hover:underline"
            >
              Cancel
            </button>
          </>
        )}
      </div>
    </section>
  );
}
