"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { getAccountDetails, type AccountDetails } from "@/lib/api/account";
import { editProfileSection } from "@/components/app/profileEvents";
import { forgotPassword } from "@/lib/api/auth";
import {
  RESUME_DOWNLOAD_URL,
  deleteStoredResume,
  getStoredResume,
  type ProfileSetupData,
  type StoredResume,
} from "@/lib/api/profileSetup";

/**
 * The cards on My account other than Privacy: who the account belongs to, how
 * the person signs in, the stored resume, and what is still to come. Each one
 * loads on its own and hides itself if its data cannot be read, so one failing
 * request never blanks the page.
 */

export const card = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6";

export function SectionTitle({ id, tone, children }: { id: string; tone: string; children: ReactNode }) {
  return (
    <h2 id={id} className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-wide text-[#0F172A]">
      <span aria-hidden="true" className={tone}>▮</span>
      {children}
    </h2>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 border-b border-slate-100 py-3 last:border-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <dt className="text-xs font-bold uppercase tracking-wide text-slate-400">{label}</dt>
      <dd className="min-w-0 break-words text-sm font-medium text-slate-800 sm:text-right">{children}</dd>
    </div>
  );
}

const ACCOUNT_TYPES: Record<string, string> = {
  individual: "Individual",
  organization: "Organisation",
  institution: "Institute",
};

export function AccountDetailsCard({ details }: { details: AccountDetails | null }) {
  if (!details) return null;
  const since = details.createdAt ? new Date(details.createdAt) : null;
  return (
    <section aria-labelledby="details-heading" className={card}>
      <SectionTitle id="details-heading" tone="text-indigo-500">Account details</SectionTitle>
      <p className="mt-1 text-xs text-slate-500">How the platform knows you. These come from sign-up and cannot be edited here.</p>
      <dl className="mt-3">
        {details.fullName ? <Row label="Name">{details.fullName}</Row> : null}
        <Row label="Email">
          {details.email}{" "}
          <span className={`ml-1 rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${details.emailVerified ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
            {details.emailVerified ? "Verified" : "Not verified"}
          </span>
        </Row>
        {details.phone ? <Row label="Mobile">{details.phone}</Row> : null}
        {details.accountType ? <Row label="Account type">{ACCOUNT_TYPES[details.accountType] ?? details.accountType}</Row> : null}
        {since && !Number.isNaN(since.getTime()) ? (
          <Row label="Member since">{since.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}</Row>
        ) : null}
      </dl>
    </section>
  );
}

export function ProfileCard({ me }: { me: ProfileSetupData | null }) {
  if (!me) return null;
  return (
    <section aria-labelledby="profile-heading" className={card}>
      <SectionTitle id="profile-heading" tone="text-emerald-500">Your profile</SectionTitle>
      <dl className="mt-3">
        <Row label="Username">{me.username ? `@${me.username}` : "Not set"}</Row>
        <Row label="Location">{me.location || "Not set"}</Row>
        <Row label="Skills">{me.skills.length > 0 ? `${me.skills.length} added` : "None yet"}</Row>
      </dl>
      <button type="button" onClick={() => editProfileSection("about")} className="mt-3 inline-flex min-h-[40px] cursor-pointer items-center rounded-xl bg-indigo-600 px-4 text-xs font-bold text-white hover:bg-indigo-700">
        Edit my profile
      </button>
    </section>
  );
}

export function SecurityCard({ email }: { email: string | null }) {
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  if (!email) return null;

  async function send() {
    setState("sending");
    try {
      await forgotPassword({ identifier: email as string });
      setState("sent");
    } catch {
      // The server answers the same either way; a failure here is the network.
      setState("failed");
    }
  }

  return (
    <section aria-labelledby="security-heading" className={card}>
      <SectionTitle id="security-heading" tone="text-rose-500">Password and security</SectionTitle>
      <p className="mt-1 text-xs text-slate-500">
        To change your password we email a one-time code to <strong className="text-slate-700">{email}</strong>.
      </p>
      {state === "sent" ? (
        <p role="status" className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          If that account can be recovered, a code is on its way.{" "}
          <Link href={`/forgot-password?identifier=${encodeURIComponent(email)}&step=code`} className="font-bold underline">
            Enter the code
          </Link>
        </p>
      ) : (
        <button
          type="button"
          onClick={send}
          disabled={state === "sending"}
          className="mt-3 inline-flex min-h-[40px] cursor-pointer items-center rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-800 transition hover:bg-slate-50 disabled:opacity-60"
        >
          {state === "sending" ? "Sending…" : "Email me a code"}
        </button>
      )}
      {state === "failed" ? (
        <p role="alert" className="mt-2 text-xs font-medium text-rose-600">Could not reach the server. Try again.</p>
      ) : null}
    </section>
  );
}

const formatSize = (bytes: number) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

export function ResumeCard() {
  const [file, setFile] = useState<StoredResume | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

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

  if (file === undefined) return null;
  return (
    <section aria-labelledby="resume-heading" className={card}>
      <SectionTitle id="resume-heading" tone="text-amber-500">Resume</SectionTitle>
      {file ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-50 p-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-slate-900">{file.fileName}</p>
            <p className="text-[11px] text-slate-500">
              {formatSize(file.sizeBytes)} · uploaded {new Date(file.uploadedAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}
            </p>
          </div>
          <div className="flex gap-2">
            <a href={RESUME_DOWNLOAD_URL} className="inline-flex min-h-[36px] items-center rounded-lg bg-indigo-600 px-3 text-xs font-bold text-white hover:bg-indigo-700">
              Download
            </a>
            <button type="button" onClick={remove} className="inline-flex min-h-[36px] cursor-pointer items-center rounded-lg border border-rose-200 bg-white px-3 text-xs font-bold text-rose-600 hover:bg-rose-50">
              Remove
            </button>
          </div>
        </div>
      ) : (
        <p className="mt-2 text-sm text-slate-600">
          No resume stored. You can upload one while{" "}
          <Link href="/profile-setup" className="font-semibold text-indigo-700 underline">setting up your profile</Link>.
        </p>
      )}
      {error ? <p role="alert" className="mt-2 text-xs font-medium text-rose-600">{error}</p> : null}
    </section>
  );
}

const SOON = [
  ["Notifications", "Choose which emails and alerts you get."],
  ["Active sessions", "See where you are signed in and sign out other devices."],
  ["Download my data", "Get a copy of your profile and posts."],
  ["Delete my account", "Remove your account and everything on it."],
] as const;

export function ComingSoonCard() {
  return (
    <section aria-labelledby="soon-heading" className={card}>
      <SectionTitle id="soon-heading" tone="text-slate-400">Coming soon</SectionTitle>
      <ul className="mt-3 divide-y divide-slate-100">
        {SOON.map(([title, text]) => (
          <li key={title} className="flex items-center justify-between gap-3 py-3">
            <span>
              <span className="block text-sm font-bold text-slate-800">{title}</span>
              <span className="block text-xs text-slate-500">{text}</span>
            </span>
            <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-slate-500">Soon</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Loads the account details once, for the cards that need them. */
export function useAccountDetails() {
  const [details, setDetails] = useState<AccountDetails | null>(null);
  useEffect(() => {
    let cancelled = false;
    getAccountDetails().then((d) => !cancelled && setDetails(d));
    return () => {
      cancelled = true;
    };
  }, []);
  return details;
}
