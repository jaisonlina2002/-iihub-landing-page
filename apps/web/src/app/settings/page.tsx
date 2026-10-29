"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { SecurityCard, useAccountDetails } from "@/components/account/AccountSections";
import PrivacySection from "@/components/account/PrivacySection";
import AppShell from "@/components/app/AppShell";
import Avatar from "@/components/app/Avatar";
import Glyph from "@/components/app/Glyph";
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

/** Outline icon paths (24px grid), drawn by <Glyph>. */
const ICON = {
  eye: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  bell: "M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0",
  lock: "M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4",
  sliders: "M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 4v4M7 10v4M17 16v4",
  database: "M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
  flask: "M9 3h6M10 3v6L4 19a2 2 0 0 0 1.7 3h12.6A2 2 0 0 0 20 19l-6-10V3",
  chat: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z",
  clock: "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z",
  coins: "M12 6c-4 0-7 1-7 2.5S8 11 12 11s7-1 7-2.5S16 6 12 6zM5 8.5v4C5 14 8 15 12 15s7-1 7-2.5v-4M5 12.5v4C5 18 8 19 12 19s7-1 7-2.5v-4",
  download: "M12 3v12M7 10l5 5 5-5M5 21h14",
  device: "M7 2h10a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zM11 18h2",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4",
  mail: "M3 5h18v14H3zM3 7l9 6 9-6",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1",
  arrow: "M5 12h14M13 6l6 6-6 6",
  check: "M5 12l5 5 9-10",
  sparkle: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z",
  warn: "M12 9v4M12 17h.01M10.3 3.9L2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
} as const;

const card = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6";
const soonPill =
  "inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wide text-slate-500";

const SECTIONS = [
  { id: "privacy-visibility", label: "Privacy & Visibility", icon: ICON.eye, live: true },
  { id: "notifications-alerts", label: "Notifications & Alerts", icon: ICON.bell, live: false },
  { id: "security-login", label: "Security & Login", icon: ICON.lock, live: true },
  { id: "feed-discovery", label: "Feed & Curation", icon: ICON.sliders, live: false },
  { id: "data-compliance", label: "Data & Privacy", icon: ICON.database, live: false },
  { id: "danger-zone", label: "Account Deletion", icon: ICON.trash, live: false, danger: true },
] as const;

const NOTIFICATIONS = [
  { icon: ICON.flask, title: "Patent & research inquiries", text: "When a verified institution asks about your technical work.", channels: ["In-app", "Email"] },
  { icon: ICON.chat, title: "Mentor & peer reviews", text: "Feedback and validation notes on your posts.", channels: ["In-app", "Email"] },
  { icon: ICON.clock, title: "Challenge & grant deadlines", text: "Reminders before hackathons and grant cut-offs.", channels: ["SMS", "Email"] },
  { icon: ICON.coins, title: "Credit receipts & balance", text: "Receipts, and a warning when your credits run low.", channels: ["Email"] },
] as const;

const FEED_OPTIONS = [
  { title: "Hide expired challenges and grants", text: "Keeps your feed fresh by removing closed opportunities." },
  { title: "Blur unverified claims", text: "Obscure posts that have not cleared verification yet." },
  { title: "Show all campus hackathon notices", text: "Include inter-college meets from every region." },
] as const;

/** Icon tile + title + one line of help, with an optional status or action on the right. */
function SectionHead({
  icon,
  tile,
  title,
  text,
  children,
}: {
  icon: string;
  tile: string;
  title: string;
  text: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        <span aria-hidden="true" className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${tile}`}>
          <Glyph d={icon} className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h2 className="text-base font-extrabold text-[#0F172A]">{title}</h2>
          <p className="text-xs leading-5 text-slate-500">{text}</p>
        </div>
      </div>
      {children}
    </div>
  );
}

function SoonPill({ children = "Coming soon" }: { children?: ReactNode }) {
  return (
    <span className={soonPill}>
      <Glyph d={ICON.clock} className="h-3 w-3" /> {children}
    </span>
  );
}

/** A switched-off switch: visible so the design is clear, but it cannot be changed yet. */
function SoonSwitch({ label }: { label: string }) {
  return (
    <span className="relative inline-flex h-6 w-11 shrink-0 items-center">
      <input type="checkbox" role="switch" disabled aria-label={`${label} (coming soon)`} className="peer sr-only" />
      <span aria-hidden="true" className="h-6 w-11 rounded-full bg-slate-300 transition peer-checked:bg-indigo-600" />
      <span aria-hidden="true" className="absolute left-0.5 h-5 w-5 rounded-full bg-white shadow transition peer-checked:translate-x-5" />
    </span>
  );
}

function SoonRow({ icon, title, text, extra }: { icon?: string; title: string; text: string; extra?: ReactNode }) {
  return (
    <label className="flex cursor-not-allowed items-start justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 opacity-80">
      <span className="flex min-w-0 items-start gap-3">
        {icon ? (
          <span aria-hidden="true" className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-indigo-600 ring-1 ring-slate-200">
            <Glyph d={icon} className="h-4 w-4" />
          </span>
        ) : null}
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-slate-800">{title}</span>
          <span className="block text-xs leading-5 text-slate-500">{text}</span>
          {extra}
        </span>
      </span>
      <SoonSwitch label={title} />
    </label>
  );
}

export default function SettingsPage() {
  const { me } = useMe();
  const details = useAccountDetails();
  const privacy = usePrivacySettings();
  const [credit, setCredit] = useState<CreditState>({ status: "loading" });
  const [active, setActive] = useState<string>(SECTIONS[0].id);

  useEffect(() => {
    let cancelled = false;
    fetchCreditState().then((s) => !cancelled && setCredit(s));
    return () => {
      cancelled = true;
    };
  }, []);

  // Highlight the section list entry for whichever section is in view.
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (visible) setActive(visible.target.id);
      },
      { rootMargin: "-140px 0px -60% 0px" },
    );
    SECTIONS.forEach((s) => {
      const el = document.getElementById(s.id);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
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
              <div className="px-2 pb-3">
                <p className="text-base font-extrabold text-[#0F172A]">Settings</p>
                <p className="text-xs text-slate-500">Manage platform preferences &amp; controls</p>
              </div>
              <nav aria-label="Settings" className="space-y-1">
                {SECTIONS.map((s) => {
                  const on = active === s.id;
                  const danger = "danger" in s;
                  return (
                    <a
                      key={s.id}
                      href={`#${s.id}`}
                      onClick={() => setActive(s.id)}
                      aria-current={on ? "true" : undefined}
                      className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${
                        on
                          ? danger ? "bg-rose-50 text-rose-700" : "bg-indigo-50 text-indigo-700"
                          : danger ? "text-rose-600 hover:bg-rose-50" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Glyph d={s.icon} className="h-[18px] w-[18px]" />
                        {s.label}
                      </span>
                      {s.live ? (
                        on ? <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-indigo-600" /> : null
                      ) : (
                        <span className={soonPill}>Soon</span>
                      )}
                    </a>
                  );
                })}
              </nav>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-start gap-3">
                <Avatar src={me?.avatarUrl} name={username} size={44} />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1 truncate text-sm font-extrabold text-[#0F172A]">
                    <span className="truncate">{displayName}</span>
                    {details?.emailVerified ? <Glyph d={ICON.check} className="h-3.5 w-3.5 shrink-0 text-emerald-600" /> : null}
                  </p>
                  <p className="truncate text-xs text-slate-500">{me?.location || (username ? `@${username}` : "")}</p>
                  <Link href="/account" className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:underline">
                    Go to My Account <Glyph d={ICON.arrow} className="h-3 w-3" />
                  </Link>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center gap-3">
                <span aria-hidden="true" className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-[#FF9933]">
                  <Glyph d={ICON.coins} className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-xs font-semibold text-slate-500">Credit balance</p>
                  <p className="text-base font-extrabold text-[#0F172A]">
                    {balance === null ? "—" : `${balance} credit${balance === 1 ? "" : "s"}`}
                  </p>
                </div>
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
            <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-r from-[#0F172A] to-[#1E1B4B] p-6 text-white shadow-sm">
              <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-16 h-52 w-52 rounded-full bg-[radial-gradient(closest-side,rgba(255,153,51,0.35),transparent)]" />
              <div aria-hidden="true" className="pointer-events-none absolute -bottom-20 left-1/3 h-52 w-52 rounded-full bg-[radial-gradient(closest-side,rgba(99,102,241,0.4),transparent)]" />
              <div className="relative flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <p className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[#FFB866]">
                    <Glyph d={ICON.sparkle} className="h-3 w-3" /> Preferences center
                  </p>
                  <h1 className="text-2xl font-extrabold tracking-tight">Settings &amp; Preferences</h1>
                  <p className="mt-1 max-w-2xl text-sm leading-relaxed text-slate-300">
                    Control who can see your profile, how you are contacted, what your feed shows, and how you sign in.
                  </p>
                </div>
                <Link href="/account" className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-[#0F172A] shadow-sm hover:bg-slate-100">
                  <Glyph d={ICON.user} className="h-4 w-4 text-indigo-600" /> Manage My Account
                </Link>
              </div>
            </div>

            {/* Privacy: live */}
            <section id="privacy-visibility" aria-labelledby="privacy-title" className={`${card} scroll-mt-36 space-y-5`}>
              <SectionHead icon={ICON.eye} tile="bg-amber-50 text-amber-600" title="Privacy & Visibility" text="Choose who can see your profile and whether your contact details stay hidden.">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-700">
                  <Glyph d={ICON.check} className="h-3 w-3" /> Live
                </span>
              </SectionHead>
              <span id="privacy-title" className="sr-only">Privacy and visibility</span>
              {privacy.loadError ? (
                <p role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
                  <Glyph d={ICON.warn} className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    {privacy.loadError.message}{" "}
                    {privacy.loadError.status === 401 ? <Link href="/login" className="font-bold underline">Log in</Link> : null}
                  </span>
                </p>
              ) : (
                <PrivacySection values={privacy.values} onChange={privacy.change} error={privacy.fieldError} />
              )}
              {privacy.saveError ? (
                <p role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
                  <Glyph d={ICON.warn} className="mt-0.5 h-4 w-4 shrink-0" /> {privacy.saveError}
                </p>
              ) : null}
              {privacy.justSaved ? (
                <p role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
                  <Glyph d={ICON.check} className="h-4 w-4" /> Saved.
                </p>
              ) : null}
              <div className="flex justify-end border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={privacy.save}
                  disabled={privacy.saving || !privacy.changed}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#FF9933] to-amber-600 px-6 py-2.5 text-sm font-bold text-white shadow-sm transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {privacy.saving ? "Saving…" : "Save privacy rules"}
                </button>
              </div>
            </section>

            {/* Notifications: coming soon */}
            <section id="notifications-alerts" aria-labelledby="notif-title" className={`${card} scroll-mt-36 space-y-4`}>
              <SectionHead icon={ICON.bell} tile="bg-indigo-50 text-indigo-600" title="Notifications & Communication" text="Choose how you hear about activity on your work.">
                <SoonPill />
              </SectionHead>
              <span id="notif-title" className="sr-only">Notifications</span>
              <div className="grid gap-3 md:grid-cols-2">
                {NOTIFICATIONS.map((n) => (
                  <SoonRow
                    key={n.title}
                    icon={n.icon}
                    title={n.title}
                    text={n.text}
                    extra={
                      <span className="mt-2 flex flex-wrap gap-1.5">
                        {n.channels.map((c) => (
                          <span key={c} className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600">
                            <Glyph d={c === "Email" ? ICON.mail : c === "SMS" ? ICON.device : ICON.bell} className="h-3 w-3" /> {c}
                          </span>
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
                <SectionHead icon={ICON.shield} tile="bg-emerald-50 text-emerald-600" title="Two-factor sign-in and devices" text="Extra protection and the list of devices that are signed in.">
                  <SoonPill />
                </SectionHead>
                <p className="text-xs text-slate-500">Two-factor sign-in and signed-in device management are planned. Until then, your password code is the way to secure the account.</p>
              </div>
            </section>

            {/* Feed: coming soon */}
            <section id="feed-discovery" aria-labelledby="feed-title" className={`${card} scroll-mt-36 space-y-4`}>
              <SectionHead icon={ICON.sliders} tile="bg-sky-50 text-sky-600" title="Feed & Curation" text="Tailor which posts show on your home feed.">
                <SoonPill />
              </SectionHead>
              <span id="feed-title" className="sr-only">Feed and curation</span>
              <div className="space-y-3">
                {FEED_OPTIONS.map((o) => (
                  <SoonRow key={o.title} title={o.title} text={o.text} />
                ))}
              </div>
            </section>

            {/* Data and deletion: coming soon */}
            <section id="data-compliance" aria-labelledby="data-title" className={`${card} scroll-mt-36 space-y-4`}>
              <SectionHead icon={ICON.database} tile="bg-slate-100 text-slate-600" title="Data & DPDP compliance" text="Download your data or ask for it to be erased under the DPDP Act.">
                <SoonPill />
              </SectionHead>
              <span id="data-title" className="sr-only">Data and privacy</span>
              <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center">
                <div className="flex items-start gap-3">
                  <span aria-hidden="true" className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-indigo-600 ring-1 ring-slate-200">
                    <Glyph d={ICON.download} className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-800">Export your data</p>
                    <p className="text-xs text-slate-500">A download of your profile, posts and credit history.</p>
                  </div>
                </div>
                <button type="button" disabled className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-500 opacity-70">
                  <Glyph d={ICON.download} className="h-3.5 w-3.5" /> Request archive
                </button>
              </div>
              <div id="danger-zone" className="flex scroll-mt-36 flex-col justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50/60 p-4 sm:flex-row sm:items-center">
                <div className="flex items-start gap-3">
                  <span aria-hidden="true" className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-rose-600 ring-1 ring-rose-200">
                    <Glyph d={ICON.trash} className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-rose-700">Delete account</p>
                    <p className="text-xs text-slate-600">Permanently remove your account and its data. Not available yet; to ask for deletion now, contact support.</p>
                  </div>
                </div>
                <button type="button" disabled className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-xl border border-rose-300 bg-white px-4 py-2 text-xs font-bold text-rose-600 opacity-70">
                  <Glyph d={ICON.trash} className="h-3.5 w-3.5" /> Request deletion
                </button>
              </div>
            </section>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
