"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import Glyph from "@/components/app/Glyph";
import IconButton from "@/components/app/IconButton";
import { ICON } from "@/components/app/icons";
import { ACCOUNT_UPDATED_EVENT } from "@/components/app/profileEvents";
import { AccountError, changePassword, getAccountDetails, type AccountDetails, type ContactChannel } from "@/lib/api/account";
import { forgotPassword } from "@/lib/api/auth";
import { validateNewPassword } from "@/lib/validation/auth";
import ContactDialog from "./ContactDialog";
import {
  RESUME_DOWNLOAD_URL,
  deleteStoredResume,
  getStoredResume,
  uploadResume,
  type StoredResume,
} from "@/lib/api/profileSetup";

/**
 * The cards on My account: who the account belongs to, how the person signs
 * in, and the stored resume. Each one loads on its own and hides itself if its
 * data cannot be read, so one failing request never blanks the page. They are
 * also used on Settings (the password card).
 */

export const card = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6";

/** A card heading: an icon in a coloured tile and the title. The one line of help is the icon's tooltip. */
export function SectionTitle({
  id,
  icon,
  tile,
  title,
  text,
  children,
}: {
  id: string;
  icon: string;
  tile: string;
  title: string;
  text?: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        <span title={text} aria-hidden="true" className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${tile}`}>
          <Glyph d={icon} className="h-5 w-5" />
        </span>
        <h2 id={id} className="min-w-0 text-base font-extrabold text-[#0F172A]">{title}</h2>
      </div>
      {children}
    </div>
  );
}

function Row({ icon, label, children, actions }: { icon: string; label: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex items-center gap-3 border-b border-slate-100 py-3 last:border-0">
      <span title={label} aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-50 text-slate-500 ring-1 ring-slate-200">
        <Glyph d={icon} className="h-4 w-4" />
      </span>
      <dl className="flex min-w-0 flex-1 items-center">
        <dt className="sr-only">{label}</dt>
        <dd className="min-w-0 flex-1 break-words text-sm font-semibold text-slate-800">{children}</dd>
      </dl>
      {actions ? <div className="flex shrink-0 gap-1.5">{actions}</div> : null}
    </div>
  );
}

export function StatusIcon({ verified, what }: { verified: boolean; what?: string }) {
  const label = `${what ? what + " " : ""}${verified ? "verified" : "not verified"}`.replace(/^./, (c) => c.toUpperCase());
  return (
    <span
      role="img"
      aria-label={verified ? "Verified" : "Not verified"}
      title={label}
      className={`ml-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full align-middle ${verified ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}
    >
      <Glyph d={verified ? ICON.check : ICON.warn} className="h-3 w-3" />
    </span>
  );
}

export const ACCOUNT_TYPES: Record<string, string> = {
  individual: "Individual",
  organization: "Organisation",
  institution: "Institute",
};

export function AccountDetailsCard({ details, username }: { details: AccountDetails | null; username?: string }) {
  const [dialog, setDialog] = useState<{ channel: ContactChannel; mode: "verify" | "change" } | null>(null);
  if (!details) return null;
  const since = details.createdAt ? new Date(details.createdAt) : null;
  const open = (channel: ContactChannel, mode: "verify" | "change") => setDialog({ channel, mode });
  return (
    <section aria-labelledby="details-heading" className={card}>
      <SectionTitle
        id="details-heading"
        icon={ICON.badge}
        tile="bg-indigo-50 text-indigo-600"
        title="Account details"
        text="Your name, email and mobile number. Changing the email or mobile is confirmed with a code."
      />
      <div className="mt-2">
        {details.fullName ? <Row icon={ICON.user} label="Name">{details.fullName}</Row> : null}
        {username ? <Row icon={ICON.badge} label="Username">@{username}</Row> : null}
        <Row
          icon={ICON.mail}
          label="Email"
          actions={
            <>
              {details.emailVerified ? null : <IconButton icon={ICON.shield} label="Verify" tone="warn" onClick={() => open("email", "verify")} />}
              <IconButton icon={ICON.edit} label="Change" onClick={() => open("email", "change")} />
            </>
          }
        >
          {details.email} <StatusIcon verified={details.emailVerified} />
        </Row>
        <Row
          icon={ICON.phone}
          label="Mobile"
          actions={
            <>
              {details.phone && !details.phoneVerified ? <IconButton icon={ICON.shield} label="Verify" tone="warn" onClick={() => open("phone", "verify")} /> : null}
              <IconButton icon={details.phone ? ICON.edit : ICON.plus} label={details.phone ? "Change" : "Add"} onClick={() => open("phone", "change")} />
            </>
          }
        >
          {details.phone ? (
            <>
              {details.phone} <StatusIcon verified={details.phoneVerified} />
            </>
          ) : (
            <span className="font-medium text-slate-400">&mdash;</span>
          )}
        </Row>
        {details.accountType ? <Row icon={ICON.shield} label="Account type">{ACCOUNT_TYPES[details.accountType] ?? details.accountType}</Row> : null}
        {since && !Number.isNaN(since.getTime()) ? (
          <Row icon={ICON.calendar} label="Member since">
            {since.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}
          </Row>
        ) : null}
      </div>
      {dialog ? (
        <ContactDialog
          channel={dialog.channel}
          mode={dialog.mode}
          current={dialog.channel === "email" ? details.email : details.phone}
          onClose={() => setDialog(null)}
        />
      ) : null}
    </section>
  );
}

const fieldClass =
  "h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 shadow-sm outline-none transition focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100";

type PasswordErrors = { current?: string; password?: string; confirmPassword?: string; form?: string };

/**
 * Password: change it by typing the current one, or, if it is forgotten, get a
 * code by email (the same flow as the sign-in page's "Forgot password").
 */
export function SecurityCard({ email }: { email: string | null }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<PasswordErrors>({});
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [codeState, setCodeState] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  if (!email) return null;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setDone(null);
    const problems: PasswordErrors = { ...validateNewPassword({ password: next, confirmPassword: confirm }) };
    if (!current) problems.current = "Enter your current password.";
    setErrors(problems);
    if (Object.keys(problems).length > 0) return;

    setBusy(true);
    try {
      const result = await changePassword(current, next);
      setDone(result.message);
      setCurrent("");
      setNext("");
      setConfirm("");
    } catch (e) {
      setErrors({ form: e instanceof AccountError ? e.message : "Something went wrong. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  async function sendCode() {
    setCodeState("sending");
    try {
      await forgotPassword({ identifier: email as string });
      setCodeState("sent");
    } catch {
      // The server answers the same either way; a failure here is the network.
      setCodeState("failed");
    }
  }

  return (
    <section aria-labelledby="security-heading" className={card}>
      <SectionTitle
        id="security-heading"
        icon={ICON.lock}
        tile="bg-rose-50 text-rose-600"
        title="Password and security"
        text="Change your password. Other devices are signed out when you do."
      />

      <form onSubmit={submit} noValidate className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="pw-current" className="mb-1.5 block text-[13px] font-semibold text-slate-700">Current password</label>
          <input id="pw-current" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className={fieldClass} />
          {errors.current ? <p role="alert" className="mt-1 text-xs font-medium text-rose-600">{errors.current}</p> : null}
        </div>
        <div>
          <label htmlFor="pw-new" className="mb-1.5 block text-[13px] font-semibold text-slate-700">New password</label>
          <input id="pw-new" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} className={fieldClass} />
          {errors.password ? <p role="alert" className="mt-1 text-xs font-medium text-rose-600">{errors.password}</p> : null}
        </div>
        <div>
          <label htmlFor="pw-confirm" className="mb-1.5 block text-[13px] font-semibold text-slate-700">Confirm new password</label>
          <input id="pw-confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={fieldClass} />
          {errors.confirmPassword ? <p role="alert" className="mt-1 text-xs font-medium text-rose-600">{errors.confirmPassword}</p> : null}
        </div>
        {errors.form ? <p role="alert" className="text-sm font-medium text-rose-600 sm:col-span-2">{errors.form}</p> : null}
        {done ? (
          <p role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 sm:col-span-2">
            <Glyph d={ICON.check} className="h-4 w-4 shrink-0" /> {done}
          </p>
        ) : null}
        <div className="sm:col-span-2">
          <IconButton type="submit" icon={ICON.key} label={busy ? "Changing…" : "Change password"} tone="primary" size="md" disabled={busy} />
        </div>
      </form>

      <div className="mt-5 border-t border-slate-100 pt-4">
        <p className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          <Glyph d={ICON.mail} className="h-4 w-4 text-slate-400" />
          <span title={`We email a one-time code to ${email}. Enter it to choose a new password.`}>Forgot your current password?</span>
        </p>
        {codeState === "sent" ? (
          <p role="status" className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
            <Glyph d={ICON.check} className="h-4 w-4 shrink-0" />
            <span>
              If that account can be recovered, a code is on its way.{" "}
              <Link href={`/forgot-password?identifier=${encodeURIComponent(email)}&step=code`} className="font-bold underline">
                Enter the code
              </Link>
            </span>
          </p>
        ) : (
          <IconButton className="mt-3" icon={ICON.mail} label={codeState === "sending" ? "Sending…" : "Email me a code"} size="md" disabled={codeState === "sending"} onClick={sendCode} />
        )}
        {codeState === "failed" ? (
          <p role="alert" className="mt-2 text-xs font-medium text-rose-600">Could not reach the server. Try again.</p>
        ) : null}
      </div>
    </section>
  );
}

const formatSize = (bytes: number) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

const RESUME_MAX_BYTES = 5 * 1024 * 1024;
const RESUME_TYPES = /\.(pdf|docx|txt)$/i;

export function ResumeCard() {
  const [file, setFile] = useState<StoredResume | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    getStoredResume()
      .then((f) => !cancelled && setFile(f))
      .catch(() => !cancelled && setFile(null));
    return () => {
      cancelled = true;
    };
  }, []);

  async function remove() {
    setError(null);
    try {
      await deleteStoredResume();
      setFile(null);
    } catch {
      setError("Could not remove the resume. Try again.");
    }
  }

  async function upload(chosen: File | undefined) {
    if (!chosen) return;
    setError(null);
    if (!RESUME_TYPES.test(chosen.name)) {
      setError("Upload a PDF, Word (.docx) or text (.txt) file.");
    } else if (chosen.size > RESUME_MAX_BYTES) {
      setError("That file is larger than 5 MB.");
    } else {
      setBusy(true);
      try {
        const result = await uploadResume(chosen);
        setFile(result.file);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not upload the resume. Try again.");
      } finally {
        setBusy(false);
      }
    }
    if (picker.current) picker.current.value = "";
  }

  if (file === undefined) return null;
  return (
    <section aria-labelledby="resume-heading" className={card}>
      <SectionTitle
        id="resume-heading"
        icon={ICON.file}
        tile="bg-amber-50 text-amber-600"
        title="Resume"
        text="One file kept with your account. PDF, Word or text, up to 5 MB."
      />
      {file ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-50 p-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-slate-900">{file.fileName}</p>
            <p className="text-[11px] text-slate-500">
              {formatSize(file.sizeBytes)} · uploaded {new Date(file.uploadedAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}
            </p>
          </div>
          <div className="flex gap-2">
            <IconButton href={RESUME_DOWNLOAD_URL} icon={ICON.download} label="Download" tone="primary" />
            <IconButton icon={ICON.trash} label="Remove" tone="danger" onClick={remove} />
          </div>
        </div>
      ) : (
        <p className="mt-3 flex items-center gap-2 text-sm text-slate-400"><Glyph d={ICON.file} className="h-4 w-4" /> &mdash;</p>
      )}
      <input ref={picker} type="file" accept=".pdf,.docx,.txt" id="resume-file" className="sr-only" onChange={(e) => upload(e.target.files?.[0])} />
      <label
        htmlFor="resume-file"
        title={busy ? "Uploading…" : file ? "Replace resume" : "Upload resume"}
        className={`group relative mt-3 inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-50 ${busy ? "pointer-events-none opacity-60" : ""}`}
      >
        <Glyph d={ICON.upload} className="h-5 w-5" />
        <span className="sr-only">{busy ? "Uploading…" : file ? "Replace resume" : "Upload resume"}</span>
      </label>
      {error ? <p role="alert" className="mt-2 text-xs font-medium text-rose-600">{error}</p> : null}
    </section>
  );
}

/** Loads the account details, and again whenever the name, email or mobile changes. */
export function useAccountDetails() {
  const [details, setDetails] = useState<AccountDetails | null>(null);
  useEffect(() => {
    let cancelled = false;
    const load = () => getAccountDetails().then((d) => !cancelled && setDetails(d));
    load();
    window.addEventListener(ACCOUNT_UPDATED_EVENT, load);
    return () => {
      cancelled = true;
      window.removeEventListener(ACCOUNT_UPDATED_EVENT, load);
    };
  }, []);
  return details;
}
