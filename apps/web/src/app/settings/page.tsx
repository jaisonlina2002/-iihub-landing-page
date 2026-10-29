"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { SecurityCard, useAccountDetails } from "@/components/account/AccountSections";
import PrivacySection from "@/components/account/PrivacySection";
import AppShell from "@/components/app/AppShell";
import Avatar from "@/components/app/Avatar";
import { useMe } from "@/components/app/useMe";
import { fetchCreditState, topUpRoute, type CreditState } from "@/lib/posts/credits";
import { usePrivacySettings } from "@/lib/profile/usePrivacySettings";

/**
 * Settings & Preferences, built from the prototype's /settings screen: a
 * sticky section list and a profile and credits summary on the left, the
 * sections on the right. Privacy and password are live (they use the same
 * API as My account). Notifications, feed, two-factor, devices, export and
 * deletion have no service behind them yet, so they are shown switched off and
 * marked "Coming soon" rather than pretending to save.
 */

const card = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6";
const soonPill = "rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-slate-500";

const SECTIONS = [
  { id: "privacy-visibility", label: "Privacy & Visibility", live: true },
  { id: "notifications-alerts", label: "Notifications & Alerts", live: false },
  { id: "security-login", label: "Security & Login", live: true },
  { id: "feed-discovery", label: "Feed & Curation", live: false },
  { id: "data-compliance", label: "Data & Privacy", live: false },
  { id: "danger-zone", label: "Account Deletion", live: false, danger: true },
] as const;

const NOTIFICATIONS = [
  { title: "Patent & research inquiries", text: "When a verified institution asks about your technical work.", channels: ["In-app", "Email"] },
  { title: "Mentor & peer reviews", text: "Feedback and validation notes on your posts.", channels: ["In-app", "Email"] },
  { title: "Challenge & grant deadlines", text: "Reminders before hackathons and grant cut-offs.", channels: ["SMS", "Email"] },
  { title: "Credit receipts & balance", text: "Receipts, and a warning when your credits run low.", channels: ["Email"] },
] as const;

const FEED_OPTIONS = [
  { title: "Hide expired challenges and grants", text: "Keeps your feed fresh by removing closed opportunities." },
  { title: "Blur unverified claims", text: "Obscure posts that have not cleared verification yet." },
  { title: "Show all campus hackathon notices", text: "Include inter-college meets from every region." },
] as const;

function SectionHead({ title, text, tone, children }: { title: string; text: string; tone: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className={`flex h-10 w-10 items-center justify-center rounded-xl text-lg font-black ${tone}`}>▮</span>
        <div>
          <h2 className="text-base font-extrabold text-[#0F172A]">{title}</h2>
          <p className="text-xs text-slate-500">{text}</p>
        </div>
      </div>
      {children}
    </div>
  );
}

/** A switched-off row: the control is visible so the design is clear, but it cannot be changed yet. */
function SoonToggle({ title, text, extra }: { title: string; text: string; extra?: ReactNode }) {
  return (
    <label className="flex cursor-not-allowed items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 opacity-80">
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-slate-800">{title}</span>
        <span className="block text-xs text-slate-500">{text}</span>
        {extra}
      </span>
      <input type="checkbox" disabled aria-label={`${title} (coming soon)`} className="h-5 w-5 shrink-0 rounded accent-indigo-600" />
    </label>
  );
}

export default function SettingsPage() {
  const { me } = useMe();
  const details = useAccountDetails();
  const privacy = usePrivacySettings();
  const [credit, setCredit] = useState<CreditState>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    fetchCreditState().then((s) => !cancelled && setCredit(s));
    return () => {
      cancelled = true;
    };
  }, []);

  const balance = credit.status === "ready" ? credit.summary.balance : null;
  const topUp = topUpRoute();
  const username = me?.username ?? "";
  const displayName = details?.fullName || (username ? `@${username}` : "Your profile");

  return (
    <AppShell credits={balance}>
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <div className="grid items-start gap-6 lg:grid-cols-12">
          {/* ---------------------------------------------- left */}
          <aside aria-label="Settings sections" className="space-y-4 lg:sticky lg:top-[132px] lg:col-span-4 xl:col-span-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="px-2 pb-2">
                <p className="text-base font-extrabold text-[#0F172A]">Settings</p>
                <p className="text-xs text-slate-500">Manage platform preferences &amp; controls</p>
              </div>
              <nav aria-label="Settings" className="space-y-1">
                {SECTIONS.map((s) => (
                  <a
                    key={s.id}
                    href={`#${s.id}`}
                    className={`flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${
                      "danger" in s ? "text-rose-600 hover:bg-rose-50" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                    }`}
                  >
                    {s.label}
                    {s.live ? null : <span className={soonPill}>Soon</span>}
                  </a>
                ))}
              </nav>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-start gap-3">
                <Avatar src={me?.avatarUrl} name={username} size={44} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-extrabold text-[#0F172A]">{displayName}</p>
                  <p className="truncate text-xs text-slate-500">{me?.location || (username ? `@${username}` : "")}</p>
                  <Link href="/account" className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:underline">
                    Go to My Account →
                  </Link>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div>
                <p className="text-xs font-semibold text-slate-500">Credit balance</p>
                <p className="text-base font-extrabold text-[#0F172A]">
                  {balance === null ? "—" : `${balance} credit${balance === 1 ? "" : "s"}`}
                </p>
              </div>
              {topUp ? (
                <Link href={topUp} className="rounded-xl bg-gradient-to-r from-[#FF9933] to-amber-600 px-3.5 py-2 text-xs font-bold text-white hover:brightness-110">
                  Top up
                </Link>
              ) : (
                <span className="text-[11px] text-slate-500">Top up soon</span>
              )}
            </div>
          </aside>

          {/* ---------------------------------------------- right */}
          <div className="min-w-0 space-y-6 lg:col-span-8 xl:col-span-9">
            <div className="flex flex-col justify-between gap-4 rounded-2xl border border-white/10 bg-gradient-to-r from-[#0F172A] to-[#1E1B4B] p-6 text-white shadow-sm sm:flex-row sm:items-center">
              <div>
                <p className="mb-1.5 inline-block rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[#FFB866]">
                  Preferences center
                </p>
                <h1 className="text-2xl font-extrabold tracking-tight">Settings &amp; Preferences</h1>
                <p className="mt-1 max-w-2xl text-sm leading-relaxed text-slate-300">
                  Control who can see your profile, how you are contacted, what your feed shows, and how you sign in.
                </p>
              </div>
              <Link href="/account" className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-[#0F172A] shadow-sm hover:bg-slate-100">
                Manage My Account
              </Link>
            </div>

            {/* Privacy: live */}
            <section id="privacy-visibility" aria-labelledby="privacy-title" className={`${card} space-y-5 scroll-mt-36`}>
              <SectionHead tone="bg-amber-50 text-amber-600" title="Privacy & Visibility" text="Choose who can see your profile and whether your contact details stay hidden." />
              <span id="privacy-title" className="sr-only">Privacy and visibility</span>
              {privacy.loadError ? (
                <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
                  {privacy.loadError.message}{" "}
                  {privacy.loadError.status === 401 ? <Link href="/login" className="font-bold underline">Log in</Link> : null}
                </p>
              ) : (
                <PrivacySection values={privacy.values} onChange={privacy.change} error={privacy.fieldError} />
              )}
              {privacy.saveError ? (
                <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">{privacy.saveError}</p>
              ) : null}
              {privacy.justSaved ? (
                <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">Saved.</p>
              ) : null}
              <div className="flex justify-end border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={privacy.save}
                  disabled={privacy.saving || !privacy.changed}
                  className="rounded-xl bg-gradient-to-r from-[#FF9933] to-amber-600 px-6 py-2.5 text-sm font-bold text-white shadow-sm transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {privacy.saving ? "Saving…" : "Save privacy rules"}
                </button>
              </div>
            </section>

            {/* Notifications: coming soon */}
            <section id="notifications-alerts" aria-labelledby="notif-title" className={`${card} space-y-4 scroll-mt-36`}>
              <SectionHead tone="bg-indigo-50 text-indigo-600" title="Notifications & Communication" text="Choose how you hear about activity on your work.">
                <span className={soonPill}>Coming soon</span>
              </SectionHead>
              <span id="notif-title" className="sr-only">Notifications</span>
              <div className="grid gap-3 md:grid-cols-2">
                {NOTIFICATIONS.map((n) => (
                  <SoonToggle
                    key={n.title}
                    title={n.title}
                    text={n.text}
                    extra={
                      <span className="mt-2 flex flex-wrap gap-1.5">
                        {n.channels.map((c) => (
                          <span key={c} className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600">{c}</span>
                        ))}
                      </span>
                    }
                  />
                ))}
              </div>
              <p className="text-xs text-slate-500">Notification delivery is not switched on yet. These preferences will save once it is.</p>
            </section>

            {/* Security: password live, rest coming soon */}
            <section id="security-login" aria-labelledby="security-title" className="scroll-mt-36 space-y-4">
              <h2 id="security-title" className="sr-only">Security and login</h2>
              <SecurityCard email={details?.email ?? null} />
              <div className={`${card} space-y-3`}>
                <SectionHead tone="bg-emerald-50 text-emerald-600" title="Two-factor sign-in and devices" text="Extra protection and the list of devices that are signed in.">
                  <span className={soonPill}>Coming soon</span>
                </SectionHead>
                <p className="text-xs text-slate-500">Two-factor sign-in and signed-in device management are planned. Until then, your password code is the way to secure the account.</p>
              </div>
            </section>

            {/* Feed: coming soon */}
            <section id="feed-discovery" aria-labelledby="feed-title" className={`${card} space-y-4 scroll-mt-36`}>
              <SectionHead tone="bg-sky-50 text-sky-600" title="Feed & Curation" text="Tailor which posts show on your home feed.">
                <span className={soonPill}>Coming soon</span>
              </SectionHead>
              <span id="feed-title" className="sr-only">Feed and curation</span>
              <div className="space-y-3">
                {FEED_OPTIONS.map((o) => (
                  <SoonToggle key={o.title} title={o.title} text={o.text} />
                ))}
              </div>
            </section>

            {/* Data and deletion: coming soon */}
            <section id="data-compliance" aria-labelledby="data-title" className={`${card} space-y-4 scroll-mt-36`}>
              <SectionHead tone="bg-slate-100 text-slate-600" title="Data & DPDP compliance" text="Download your data or ask for it to be erased under the DPDP Act.">
                <span className={soonPill}>Coming soon</span>
              </SectionHead>
              <span id="data-title" className="sr-only">Data and privacy</span>
              <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center">
                <div>
                  <p className="text-sm font-semibold text-slate-800">Export your data</p>
                  <p className="text-xs text-slate-500">A download of your profile, posts and credit history.</p>
                </div>
                <button type="button" disabled className="cursor-not-allowed rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-500 opacity-70">
                  Request archive
                </button>
              </div>
              <div id="danger-zone" className="flex scroll-mt-36 flex-col justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50/60 p-4 sm:flex-row sm:items-center">
                <div>
                  <p className="text-sm font-bold text-rose-700">Delete account</p>
                  <p className="text-xs text-slate-600">Permanently remove your account and its data. Not available yet; to ask for deletion now, contact support.</p>
                </div>
                <button type="button" disabled className="cursor-not-allowed rounded-xl border border-rose-300 bg-white px-4 py-2 text-xs font-bold text-rose-600 opacity-70">
                  Request deletion
                </button>
              </div>
            </section>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
