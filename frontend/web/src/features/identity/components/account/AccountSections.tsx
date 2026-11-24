"use client";

import Link from "next/link";
import { Check, Eye, EyeOff, KeyRound, Lock, Mic, ShieldCheck, Star } from "lucide-react";
import { SettingsCard, SettingsRow, SoonBadge, rowButton } from "@/features/identity/components/settings/SettingsCard";
import { formatDate, formatSize } from "@/features/identity/components/settings/format";
import type { SecurityCheck } from "@/features/identity/components/settings/securityChecks";
import { useEffect, useRef, useState } from "react";
import ExportResumeDialog from "@/features/profile/components/ExportResumeDialog";
import Glyph from "@/shared/ui/Glyph";
import { ICON } from "@/shared/ui/icons";
import { ACCOUNT_UPDATED_EVENT, announceProfileUpdated } from "@/features/profile/components/profileEvents";
import { changePassword, getAccountDetails, type AccountDetails } from "@/features/identity/api/account";
import { displayMessage } from "@shared/api/user-message";
import { forgotPassword } from "@/features/identity/api/auth";
import { validateNewPassword } from "@shared/validation/auth";
import { applyResumeToProfile, reviewResume, type ResumeReview } from "@/features/profile/applyResume";
import { EDUCATION_LEVELS, formatMonthYear, type MonthYear } from "@/features/profile/entries";
import { RESUME_ACCEPT, validateResumeFile } from "@/features/profile/resume";
import {
  RESUME_DOWNLOAD_URL,
  deleteStoredResume,
  getProfileSetup,
  getStoredResume,
  uploadResume,
  type ProfileSetupData,
  type ParsedResume,
  type StoredResume,
} from "@/features/profile/api/profileSetup";

/**
 * The cards on My account: who the account belongs to, how the person signs
 * in, and the stored resume. Each one loads on its own and hides itself if its
 * data cannot be read, so one failing request never blanks the page. They are
 * also used on Settings (the password card).
 */

export const card = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6";

const fieldClass =
  "h-11 w-full rounded-xl border border-slate-300 bg-white pl-3.5 pr-11 text-sm text-slate-900 shadow-sm outline-none transition focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100";

type PasswordErrors = { current?: string; password?: string; confirmPassword?: string; form?: string };

/** A password box with its own show / hide button. */
function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  error,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  error?: string;
}) {
  const [shown, setShown] = useState(false);
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-semibold text-slate-700">{label}</label>
      <div className="relative">
        <input
          id={id}
          type={shown ? "text" : "password"}
          autoComplete={autoComplete}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={error ? true : undefined}
          className={`${fieldClass} ${error ? "border-rose-400 focus:border-rose-500 focus:ring-rose-100" : ""}`}
        />
        <button
          type="button"
          onClick={() => setShown((v) => !v)}
          aria-label={shown ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          aria-pressed={shown}
          className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
        >
          {shown ? <EyeOff className="h-[18px] w-[18px]" strokeWidth={1.9} aria-hidden="true" /> : <Eye className="h-[18px] w-[18px]" strokeWidth={1.9} aria-hidden="true" />}
        </button>
      </div>
      {error ? <p role="alert" className="mt-1 text-xs font-medium text-rose-600">{error}</p> : null}
    </div>
  );
}

/**
 * Password: one quiet row on the page. "Change password" opens a small dialog with
 * the form, so the settings page is not taken up by three empty boxes. A forgotten
 * current password is handled inside the dialog by emailing a code (the same flow as
 * the sign-in page's "Forgot password").
 */
/** The security meter: a score, a bar, and the three checks with what to do for the ones still open. */
function SecurityMeter({ checks }: { checks: SecurityCheck[] }) {
  const done = checks.filter((c) => c.done).length;
  const percent = Math.round((done / checks.length) * 100);
  const strong = done === checks.length;
  return (
    <div aria-label="Security meter" className="rounded-2xl border border-[#e3e9fb] bg-white p-4 sm:p-5">
      <div className="flex items-center gap-4">
        <p className="font-heading text-[30px] font-bold leading-none text-ink">
          {done}
          <span className="text-[18px] text-[#8a93ab]">/{checks.length}</span>
        </p>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-bold text-ink">{strong ? "Your account is well protected" : "Security checks"}</p>
          <div
            role="progressbar"
            aria-label="Security checks done"
            aria-valuenow={percent}
            aria-valuemin={0}
            aria-valuemax={100}
            className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#e8ecf8]"
          >
            <div className={`h-full rounded-full transition-all duration-700 ${strong ? "bg-[#128807]" : "bg-[#FF9933]"}`} style={{ width: `${percent}%` }} />
          </div>
        </div>
      </div>
      <ul className="mt-4 grid gap-2 sm:grid-cols-3">
        {checks.map(({ done: ok, label, hint, Icon }) => (
          <li key={label} className={`flex items-start gap-2.5 rounded-xl px-3 py-2.5 ${ok ? "bg-[#eef8ef]" : "bg-[#f5f7fc]"}`}>
            <span aria-hidden="true" className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${ok ? "bg-[#d9f0dc] text-[#128807]" : "bg-white text-[#8a93ab] ring-1 ring-[#e3e9fb]"}`}>
              {ok ? <Check className="h-4 w-4" strokeWidth={2.6} /> : <Icon className="h-4 w-4" strokeWidth={2} />}
            </span>
            <span className="min-w-0">
              <span className="block text-[13px] font-bold text-ink">
                {label}
                <span className="sr-only"> ({ok ? "done" : "not done"})</span>
              </span>
              {ok ? null : <span className="block text-[12px] leading-snug text-muted">{hint}</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SecurityCard({ email, checks, hasPassword = true }: { email: string | null; checks?: SecurityCheck[]; hasPassword?: boolean }) {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<PasswordErrors>({});
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [codeState, setCodeState] = useState<"idle" | "sending" | "sent" | "failed">("idle");

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, busy]);

  function close() {
    setOpen(false);
    setCurrent("");
    setNext("");
    setConfirm("");
    setErrors({});
    setCodeState("idle");
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const problems: PasswordErrors = { ...validateNewPassword({ password: next, confirmPassword: confirm }) };
    if (!current) problems.current = "Enter your current password.";
    setErrors(problems);
    if (Object.keys(problems).length > 0) return;

    setBusy(true);
    try {
      const result = await changePassword(current, next);
      close();
      setDone(result.message);
    } catch (e) {
      setErrors({ form: displayMessage(e, "Something went wrong. Please try again.") });
    } finally {
      setBusy(false);
    }
  }

  async function sendCode() {
    setCodeState("sending");
    try {
      await forgotPassword({ identifier: email ?? "" });
      setCodeState("sent");
    } catch {
      // The server answers the same either way; a failure here is the network.
      setCodeState("failed");
    }
  }

  return (
    <SettingsCard id="password-security" Icon={KeyRound} tile="bg-[#e8e6ff] text-primary" title="Password & Security" text="Safeguard your account and your sign-in.">
      <div className="space-y-3">
        {checks && checks.length > 0 ? <SecurityMeter checks={checks} /> : null}
        <SettingsRow
          Icon={Lock}
          title="Password"
          text={
            done ? (
              <p role="status" className="flex items-center gap-1.5 font-semibold text-emerald-700">
                <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2.4} aria-hidden="true" /> {done}
              </p>
            ) : hasPassword ? (
              "Choose a strong password you do not use anywhere else."
            ) : (
              "You sign in with Google. Add a password to sign in with email too."
            )
          }
          action={
            <button
              type="button"
              disabled={!email}
              onClick={() => {
                setDone(null);
                setOpen(true);
              }}
              className={rowButton}
            >
              {hasPassword ? "Change password" : "Set password"}
            </button>
          }
        />
        <SettingsRow
          Icon={ShieldCheck}
          title="Two-factor authentication"
          badge={<SoonBadge />}
          text="Extra sign-in protection and a list of signed-in devices are planned."
          action={<button type="button" disabled className={rowButton}>Configure 2FA</button>}
        />
      </div>

      {open && email ? (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <div role="dialog" aria-modal="true" aria-label={hasPassword ? "Change password" : "Set password"} className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
            <h3 className="text-lg font-extrabold text-[#0F172A]">{hasPassword ? "Change password" : "Set a password"}</h3>
            <p className="mt-0.5 text-[13px] text-slate-500">
              {hasPassword
                ? "You will be signed out of your other devices."
                : "Verify it's you with a code sent to your email, then choose a password. You can keep signing in with Google."}
            </p>

            {hasPassword ? (
            <form onSubmit={submit} noValidate className="mt-5 space-y-3.5">
              <PasswordField id="pw-current" label="Current password" autoComplete="current-password" value={current} onChange={setCurrent} error={errors.current} />
              <PasswordField id="pw-new" label="New password" autoComplete="new-password" value={next} onChange={setNext} error={errors.password} />
              <PasswordField id="pw-confirm" label="Confirm new password" autoComplete="new-password" value={confirm} onChange={setConfirm} error={errors.confirmPassword} />
              <p className="text-xs text-slate-500">8 or more characters, with upper and lower case letters, a number and a symbol.</p>
              {errors.form ? <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">{errors.form}</p> : null}
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={close}
                  disabled={busy}
                  className="min-h-[40px] cursor-pointer rounded-xl px-4 text-sm font-bold text-slate-600 transition-colors hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[40px] cursor-pointer rounded-xl bg-indigo-600 px-5 text-sm font-bold text-white transition-colors hover:bg-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-wait disabled:opacity-60"
                >
                  {busy ? "Updating…" : "Update password"}
                </button>
              </div>
            </form>
            ) : (
              <div className="mt-5 space-y-3.5">
                <p className="text-[13px] text-slate-600">
                  We email a one-time code to <span className="font-semibold text-[#0F172A]">{email}</span>. Enter it to set your password.
                </p>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={close}
                    disabled={codeState === "sending"}
                    className="min-h-[40px] cursor-pointer rounded-xl px-4 text-sm font-bold text-slate-600 transition-colors hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            <div className={`mt-4 text-[13px] text-slate-600 ${hasPassword ? "border-t border-slate-100 pt-3" : "pt-1"}`}>
              {codeState === "sent" ? (
                <p role="status" className="flex items-start gap-1.5 font-medium text-emerald-800">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={2.4} aria-hidden="true" />
                  <span>
                    A code is on its way.{" "}
                    <Link href={`/forgot-password?identifier=${encodeURIComponent(email)}&step=code`} className="font-bold underline">
                      Enter the code
                    </Link>
                  </span>
                </p>
              ) : (
                <p>
                  {hasPassword ? "Forgot it? " : ""}
                  <button
                    type="button"
                    disabled={codeState === "sending"}
                    onClick={sendCode}
                    title={`We email a one-time code to ${email}`}
                    className="cursor-pointer font-bold text-indigo-600 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:cursor-wait disabled:opacity-60"
                  >
                    {codeState === "sending" ? "Sending…" : hasPassword ? "Email me a code" : "Send code"}
                  </button>
                </p>
              )}
              {codeState === "failed" ? <p role="alert" className="mt-1.5 text-xs font-medium text-rose-600">Could not reach the server. Try again.</p> : null}
            </div>
          </div>
        </div>
      ) : null}
    </SettingsCard>
  );
}

/** The resume card keeps suggestions separate until the person approves them. */
export function ResumeCard({ compact = false, fullName = "" }: { compact?: boolean; fullName?: string }) {
  const [file, setFile] = useState<StoredResume | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [suggestions, setSuggestions] = useState<{ parsed: ParsedResume; review: ResumeReview | null; edited?: ResumeReview } | null>(null);
  const [deselected, setDeselected] = useState<Set<string>>(() => new Set());
  // A file is being dragged over the drop area.
  const [dragging, setDragging] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const uploading = useRef(false);
  // The Copilot card can be closed; a slim row brings it back.
  const [closed, setClosed] = useState(false);
  // The template picker (Export CV / PDF) and the profile data it needs.
  const [exportOpen, setExportOpen] = useState(false);
  const [setup, setSetup] = useState<ProfileSetupData | null>(null);
  // The AI readiness score: null until the person asks for it, then computed
  // from the parsed resume and profile — never a hardcoded number.
  const [match, setMatch] = useState<number | null>(null);
  // The career tool that has no backend yet says so inline.
  const [tool, setTool] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getStoredResume()
      .then((f) => !cancelled && setFile(f))
      .catch(() => {
        if (!cancelled) {
          setFile(null);
          setError("Could not load your saved resume. Refresh the page to try again.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function remove() {
    setError(null);
    setNotice(null);
    try {
      await deleteStoredResume();
      setFile(null);
      setSuggestions(null);
    } catch {
      setError("Could not remove the resume. Try again.");
    }
  }

  async function ensureSetup(): Promise<ProfileSetupData | null> {
    if (setup) return setup;
    try {
      const loaded = await getProfileSetup();
      setSetup(loaded);
      return loaded;
    } catch {
      // The picker still opens / the score reads the resume alone.
      return null;
    }
  }

  async function openTemplates() {
    setTool(null);
    setExportOpen(true);
    await ensureSetup();
  }

  /**
   * The readiness score, computed from what the resume filled in and what the
   * profile holds: skills, education, experience, the bio, certifications and
   * links — the same data a target JD would be matched against. Deterministic,
   * so the same profile always scores the same.
   */
  function analyzeReadiness() {
    void ensureSetup().then((profile) => {
      let score = 0;
      if (profile) {
        if (profile.skills.length >= 5) score += 30;
        else if (profile.skills.length >= 3) score += 20;
        else if (profile.skills.length >= 1) score += 10;
        if (profile.education.length > 0) score += 20;
        if (profile.experience.length > 0) score += 20;
        if (profile.about.trim().length >= 80) score += 15;
        else if (profile.about.trim().length > 0) score += 8;
        if (profile.certifications.length > 0) score += 10;
        if (profile.linkedin || profile.portfolio) score += 5;
      }
      if (file) score += 10; // a parsed resume on file strengthens the match
      setMatch(Math.min(100, score));
      setTool(null);
    });
  }

  async function upload(chosen: File | undefined) {
    if (!chosen || busy || uploading.current) return;
    setError(null);
    setNotice(null);
    setTool(null);
    uploading.current = true;
    setBusy(true);
    try {
      const problem = await validateResumeFile(chosen);
      if (problem) {
        setError(problem);
      } else {
        const result = await uploadResume(chosen);
        setFile(result.file);
        setDeselected(new Set());
        setSuggestions({ parsed: result, review: null });
        try {
          const review = await reviewResume(result);
          if (review.details.length || review.education.length || review.experience.length || review.skills.length || review.languages.length) {
            setSuggestions({ parsed: result, review });
            setNotice("Resume saved. Review the suggested changes before saving them to your profile.");
          } else {
            setSuggestions(null);
            setNotice("Resume saved. No complete new profile details were found.");
          }
        } catch {
          setNotice("Resume saved.");
          setError("We could not read your profile to review the suggestions. Refresh suggestions to try again.");
        }
      }
    } catch (e) {
      setError(displayMessage(e, "Could not upload the resume. Try again."));
    } finally {
      uploading.current = false;
      setBusy(false);
    }
    if (picker.current) picker.current.value = "";
  }

  async function refreshSuggestions() {
    if (!suggestions) return;
    setBusy(true);
    setError(null);
    try {
      const review = await reviewResume(suggestions.parsed);
      setDeselected(new Set());
      if (review.details.length || review.education.length || review.experience.length || review.skills.length || review.languages.length) {
        setSuggestions({ parsed: suggestions.parsed, review });
        setNotice("Suggestions refreshed. Please review them before saving.");
      } else {
        setSuggestions(null);
        setNotice("Resume saved. No complete new profile details were found.");
      }
    } catch (e) {
      setError(displayMessage(e, "Could not refresh the suggestions. Try again."));
    } finally {
      setBusy(false);
    }
  }

  async function saveSuggestions() {
    if (!suggestions?.review) return;
    setBusy(true);
    setError(null);
    try {
      const applied = await applyResumeToProfile(suggestions.parsed, suggestions.review, deselected, suggestions.edited);
      if (applied.added || applied.failed.length) {
        setSetup(null);
        setMatch(null);
        announceProfileUpdated();
      }
      if (applied.failed.length) {
        setNotice(applied.added ? `Profile updated from your resume: ${applied.added}.` : null);
        setSuggestions({ ...suggestions, review: null });
        setError(`${applied.failed.join(" and ")} could not be confirmed. Refresh suggestions before trying again.`);
      } else {
        setNotice(applied.added ? `Profile updated from your resume: ${applied.added}.` : "No new profile details were added.");
        setSuggestions(null);
      }
    } catch (e) {
      setError(displayMessage(e, "Could not save the suggestions. Refresh them and try again."));
    } finally {
      setBusy(false);
    }
  }

  function toggleSuggestion(key: string) {
    setDeselected((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function editSuggestions(edit: (review: ResumeReview) => ResumeReview) {
    setSuggestions((current) => current?.review
      ? { ...current, edited: edit(current.edited ?? current.review) }
      : current);
  }

  function dateInputs(
    label: string,
    value: MonthYear,
    onChange: (value: MonthYear) => void,
  ) {
    return (
      <span className="flex flex-wrap gap-2">
        <label>{label} month <input className="w-16 border p-1" type="number" min="1" max="12" value={value.month} disabled={busy} onChange={(e) => onChange({ ...value, month: e.target.value })} /></label>
        <label>{label} year <input className="w-20 border p-1" type="number" min="1950" max="2100" value={value.year} disabled={busy} onChange={(e) => onChange({ ...value, year: e.target.value })} /></label>
      </span>
    );
  }

  if (file === undefined) return null;
  const pick = (
    <input
      ref={picker}
      type="file"
      accept={RESUME_ACCEPT}
      id="resume-file"
      aria-label={file ? "Replace resume" : "Upload resume"}
      disabled={busy}
      className="sr-only"
      onChange={(e) => upload(e.target.files?.[0])}
    />
  );

  if (closed) {
    return (
      <section aria-labelledby="resume-heading" className={compact ? "rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" : card}>
        {pick}
        <div className="flex items-center justify-between gap-2">
          <h2 id="resume-heading" className="text-sm font-extrabold text-[#0F172A]">Resume</h2>
          <button
            type="button"
            onClick={() => setClosed(false)}
            className="cursor-pointer rounded-lg px-2 py-1 text-xs font-bold text-indigo-600 hover:bg-indigo-50 hover:text-indigo-800"
          >
            Show
          </button>
        </div>
      </section>
    );
  }

  return (
    <section aria-labelledby="resume-heading" className={compact ? "space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" : card}>
      {pick}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="resume-heading" className="text-sm font-extrabold text-[#0F172A]">Resume</h2>
            <span className="rounded-full bg-indigo-100 px-2 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wide text-indigo-700">
              AI READY
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">Manage documents, analyze role readiness, and practice interviews.</p>
        </div>
        <button
          type="button"
          onClick={() => setClosed(true)}
          aria-label="Close resume panel"
          className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-slate-100 text-slate-500 transition-colors hover:bg-slate-200 hover:text-slate-700"
        >
          <Glyph d="M6 6l12 12M18 6L6 18" className="h-4 w-4" />
        </button>
      </div>

      {/* The active resume: what the copilot works from. The file row and the
          actions are separate rows: in the ~320px drawer a single flex-wrap row
          squeezed the details into a narrow column (the reason message wrapped
          for lines) and centred Replace/Remove against it. The details now use
          the full width beside the icon; the actions sit on their own row. */}
      {file ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5">
          <div className="flex items-start gap-x-2.5">
            <Glyph d={ICON.file} className="mt-0.5 h-5 w-5 shrink-0 text-indigo-600" />
            <div className="min-w-0 flex-1">
              {file.scanStatus && file.scanStatus !== "clean" ? (
                <>
                  <p className="block truncate text-sm font-semibold text-[#0F172A]">{file.fileName}</p>
                  <p className={`text-xs ${file.scanStatus === "pending" ? "text-slate-500" : "text-rose-600"}`}>
                    {file.scanStatus === "infected"
                      ? "Failed the virus check. Upload another file."
                      : file.scanStatus === "failed"
                        ? "Could not be checked. Upload it again."
                        : "Checking for viruses…"}
                  </p>
                </>
              ) : (
                <a href={RESUME_DOWNLOAD_URL} title="Download" className="block truncate text-sm font-semibold text-[#0F172A] hover:text-indigo-700 hover:underline">
                  {file.fileName}
                </a>
              )}
              <p className="text-xs text-slate-500">
                {formatSize(file.sizeBytes)} • Active Profile
                {formatDate(file.uploadedAt) ? ` • ${formatDate(file.uploadedAt)}` : ""}
              </p>
            </div>
          </div>
          <div className="mt-2 flex items-center gap-4 pl-[30px]">
            <label
              htmlFor="resume-file"
              className={`flex cursor-pointer items-center gap-1 text-xs font-bold text-indigo-600 hover:text-indigo-800 ${busy ? "pointer-events-none opacity-60" : ""}`}
            >
              <Glyph d={ICON.upload} className="h-3.5 w-3.5" />
              {busy ? "Uploading…" : "Replace"}
            </label>
            <button
              type="button"
              onClick={remove}
              disabled={busy}
              className="cursor-pointer text-xs font-bold text-rose-600 hover:text-rose-800"
            >
              Remove
            </button>
          </div>
        </div>
      ) : null}

      {/* The copilot's actions. */}
      <ul className="space-y-2">
        <li>
          <label
            htmlFor="resume-file"
            title="Review suggestions before adding them to your profile"
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              void upload(e.dataTransfer.files?.[0]);
            }}
            className={`flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-3 transition-colors hover:border-indigo-300 hover:bg-slate-50 focus-within:ring-2 focus-within:ring-indigo-600 ${
              dragging ? "border-indigo-500 bg-indigo-50" : ""
            } ${busy ? "pointer-events-none opacity-70" : ""}`}
          >
            <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100">
              <Glyph d={ICON.file} className="h-5 w-5 text-[#0F172A]" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-bold text-[#0F172A]">
                {busy ? "Reading your resume…" : dragging ? "Drop it here" : file ? "Upload New Resume" : "Upload resume"}
              </span>
              <span className="block text-xs text-slate-500">DOCX up to 5MB. PDF uploads are temporarily unavailable.</span>
            </span>
          </label>
        </li>
        <li>
          <button
            type="button"
            disabled={!file && !setup}
            onClick={() => void openTemplates()}
            className="flex w-full cursor-pointer items-center gap-3 rounded-xl bg-[#0F172A] px-3 py-3 text-left shadow-sm transition-colors hover:bg-[#1E293B] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10">
              <Glyph d={ICON.download} className="h-5 w-5 text-white" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold text-white">Export CV / PDF</span>
              <span className="block text-xs text-slate-300">Choose 3 smart templates</span>
            </span>
          </button>
        </li>
        <li>
          <button
            type="button"
            onClick={analyzeReadiness}
            className="flex w-full cursor-pointer items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-3 text-left transition-colors hover:bg-amber-100/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
          >
            <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100">
              <Star className="h-5 w-5 text-amber-600" strokeWidth={1.9} aria-hidden="true" />
            </span>
            {/* The badge sits under the title, not beside it: at drawer
                width (~320px) a right-side badge steals the title's width
                and it collapses into one word per line. */}
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold text-[#0F172A]">Run Skill Gap Analysis</span>
              <span className="mt-0.5 block text-xs text-slate-500">
                {match === null ? "Match against Target JD" : "Based on your resume and profile"}
              </span>
              <span className="mt-1.5 inline-block rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-[#b45309]">
                {match === null ? "Analyze Readiness" : `Match ${match}%`}
              </span>
            </span>
          </button>
        </li>
        <li>
          <button
            type="button"
            onClick={() => setTool("Mock Interview is on its way — AI roleplay with a live rubric score.")}
            className="flex w-full cursor-pointer items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-3 text-left transition-colors hover:bg-emerald-100/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500"
          >
            <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100">
              <Mic className="h-5 w-5 text-emerald-600" strokeWidth={1.9} aria-hidden="true" />
            </span>
            {/* Same badge-under-title fix as the readiness card: a right-side
                badge steals the title's width at drawer width. */}
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold text-[#0F172A]">Launch Mock Interview</span>
              <span className="mt-0.5 block text-xs text-slate-500">AI roleplay &amp; live rubric score</span>
              <span className="mt-1.5 inline-block rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-[#128807]">Live</span>
            </span>
          </button>
        </li>
      </ul>

      {suggestions?.review ? (
        <div aria-label="Resume suggestions" className="space-y-2 rounded-xl border border-slate-200 p-3 text-xs text-slate-700">
          <h3 className="font-bold text-slate-900">Review suggested profile changes</h3>
          <p>These details are not saved to your profile until you choose Save. Incomplete suggestions are omitted.</p>
          <ul className="space-y-1">
            {(suggestions.edited ?? suggestions.review).details.map((item, index) => (
              <li key={item.label}>
                <label><input type="checkbox" checked={!deselected.has(`details:${index}`)} disabled={busy} onChange={() => toggleSuggestion(`details:${index}`)} /> <strong>{item.label}:</strong> {item.value}</label>
                <details><summary>Edit {item.label}</summary><label>{item.label} value <input className="w-full border p-1" value={item.value} disabled={busy} onChange={(e) => editSuggestions((review) => ({ ...review, details: review.details.map((detail, i) => i === index ? { ...detail, value: e.target.value } : detail) }))} /></label></details>
              </li>
            ))}
            {(suggestions.edited ?? suggestions.review).education.map((item, index) => (
              <li key={`education-${index}`}>
                <label><input type="checkbox" checked={!deselected.has(`education:${index}`)} disabled={busy} onChange={() => toggleSuggestion(`education:${index}`)} /> <strong>Education:</strong> {[item.institution, item.level, item.degree, item.grade, formatMonthYear(item.start), item.current ? "Present" : formatMonthYear(item.end)].filter(Boolean).join(" · ")}</label>
                <details><summary>Edit education {index + 1}</summary>
                  <label>Institution <input className="w-full border p-1" value={item.institution} disabled={busy} onChange={(e) => editSuggestions((review) => ({ ...review, education: review.education.map((entry, i) => i === index ? { ...entry, institution: e.target.value, page: null } : entry) }))} /></label>
                  <label>Education level <select value={item.level} disabled={busy} onChange={(e) => editSuggestions((review) => ({ ...review, education: review.education.map((entry, i) => i === index ? { ...entry, level: e.target.value } : entry) }))}>{EDUCATION_LEVELS.map((level) => <option key={level}>{level}</option>)}</select></label>
                  <label>Degree <input className="w-full border p-1" value={item.degree} disabled={busy} onChange={(e) => editSuggestions((review) => ({ ...review, education: review.education.map((entry, i) => i === index ? { ...entry, degree: e.target.value } : entry) }))} /></label>
                  <label>Grade <input className="w-full border p-1" value={item.grade} disabled={busy} onChange={(e) => editSuggestions((review) => ({ ...review, education: review.education.map((entry, i) => i === index ? { ...entry, grade: e.target.value } : entry) }))} /></label>
                  {dateInputs("Education start", item.start, (start) => editSuggestions((review) => ({ ...review, education: review.education.map((entry, i) => i === index ? { ...entry, start } : entry) })))}
                  <label><input type="checkbox" checked={item.current} disabled={busy} onChange={(e) => editSuggestions((review) => ({ ...review, education: review.education.map((entry, i) => i === index ? { ...entry, current: e.target.checked } : entry) }))} /> Currently studying</label>
                  {!item.current && dateInputs("Education end", item.end, (end) => editSuggestions((review) => ({ ...review, education: review.education.map((entry, i) => i === index ? { ...entry, end } : entry) })))}
                </details>
              </li>
            ))}
            {(suggestions.edited ?? suggestions.review).experience.map((item, index) => (
              <li key={`experience-${index}`}>
                <label><input type="checkbox" checked={!deselected.has(`experience:${index}`)} disabled={busy} onChange={() => toggleSuggestion(`experience:${index}`)} /> <strong>Work:</strong> {[item.organisation, item.jobTitle, formatMonthYear(item.start), item.current ? "Present" : formatMonthYear(item.end)].filter(Boolean).join(" · ")}</label>
                <details><summary>Edit work {index + 1}</summary>
                  <label>Organisation <input className="w-full border p-1" value={item.organisation} disabled={busy} onChange={(e) => editSuggestions((review) => ({ ...review, experience: review.experience.map((entry, i) => i === index ? { ...entry, organisation: e.target.value, page: null } : entry) }))} /></label>
                  <label>Job title <input className="w-full border p-1" value={item.jobTitle} disabled={busy} onChange={(e) => editSuggestions((review) => ({ ...review, experience: review.experience.map((entry, i) => i === index ? { ...entry, jobTitle: e.target.value } : entry) }))} /></label>
                  {dateInputs("Work start", item.start, (start) => editSuggestions((review) => ({ ...review, experience: review.experience.map((entry, i) => i === index ? { ...entry, start } : entry) })))}
                  <label><input type="checkbox" checked={item.current} disabled={busy} onChange={(e) => editSuggestions((review) => ({ ...review, experience: review.experience.map((entry, i) => i === index ? { ...entry, current: e.target.checked } : entry) }))} /> Currently working</label>
                  {!item.current && dateInputs("Work end", item.end, (end) => editSuggestions((review) => ({ ...review, experience: review.experience.map((entry, i) => i === index ? { ...entry, end } : entry) })))}
                </details>
              </li>
            ))}
            {suggestions.review.skills.length ? <li><strong>Skills:</strong> {(suggestions.edited ?? suggestions.review).skills.map((skill, index) => <span key={index} className="mr-2"><label><input type="checkbox" checked={!deselected.has(`skills:${index}`)} disabled={busy} onChange={() => toggleSuggestion(`skills:${index}`)} /> {skill}</label><details><summary>Edit skill {index + 1}</summary><label>Skill {index + 1} <input className="border p-1" value={skill} disabled={busy} onChange={(e) => editSuggestions((review) => ({ ...review, skills: review.skills.map((value, i) => i === index ? e.target.value : value) }))} /></label></details></span>)}</li> : null}
            {suggestions.review.languages.length ? <li><strong>Languages:</strong> {suggestions.review.languages.map((item, index) => <label key={index} className="mr-2"><input type="checkbox" checked={!deselected.has(`languages:${index}`)} disabled={busy} onChange={() => toggleSuggestion(`languages:${index}`)} /> {item.name} ({item.level})</label>)}</li> : null}
          </ul>
          <div className="flex flex-wrap gap-3">
            <button type="button" disabled={busy} onClick={() => void saveSuggestions()} className="font-bold text-indigo-700 disabled:opacity-60">Save suggestions</button>
            <button type="button" disabled={busy} onClick={() => void refreshSuggestions()} className="font-bold text-indigo-700 disabled:opacity-60">Refresh suggestions</button>
            <button type="button" disabled={busy} onClick={() => { setSuggestions(null); setNotice("Resume saved. Profile suggestions discarded."); }} className="font-bold text-slate-600 disabled:opacity-60">Discard suggestions</button>
          </div>
        </div>
      ) : null}
      {suggestions && !suggestions.review ? (
        <div aria-label="Resume suggestions" className="space-y-2 rounded-xl border border-slate-200 p-3 text-xs text-slate-700">
          <p>Refresh to review suggestions before saving.</p>
          <div className="flex flex-wrap gap-3">
            <button type="button" disabled={busy} onClick={() => void refreshSuggestions()} className="font-bold text-indigo-700 disabled:opacity-60">Refresh suggestions</button>
            <button type="button" disabled={busy} onClick={() => { setSuggestions(null); setNotice("Resume saved. Profile suggestions discarded."); }} className="font-bold text-slate-600 disabled:opacity-60">Discard suggestions</button>
          </div>
        </div>
      ) : null}

      {tool ? <p role="status" className="text-xs font-medium text-slate-600">{tool}</p> : null}
      {notice ? (
        <p role="status" className="flex items-start gap-1.5 text-xs font-medium text-emerald-700">
          <Glyph d={ICON.check} className="mt-px h-3.5 w-3.5 shrink-0" /> {notice}
        </p>
      ) : null}
      {error ? <p role="alert" className="text-xs font-medium text-rose-600">{error}</p> : null}

      {exportOpen && setup ? (
        <ExportResumeDialog me={setup} fullName={fullName} onClose={() => setExportOpen(false)} />
      ) : null}
    </section>
  );
}

/** Loads the account details, and again whenever the name, email or mobile changes. */
export function useAccountDetails() {
  return useAccountDetailsState().details;
}

/** The account details, and whether the first answer (details or a failure) has come back yet. */
export function useAccountDetailsState() {
  const [details, setDetails] = useState<AccountDetails | null>(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const load = () =>
      getAccountDetails().then((d) => {
        if (cancelled) return;
        setDetails(d);
        setLoaded(true);
      });
    load();
    window.addEventListener(ACCOUNT_UPDATED_EVENT, load);
    return () => {
      cancelled = true;
      window.removeEventListener(ACCOUNT_UPDATED_EVENT, load);
    };
  }, []);
  return { details, loaded };
}
