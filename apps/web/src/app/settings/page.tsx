"use client";

import {
  ArrowUpRight, Bell, Coins, Download, ExternalLink, Eye, FileText, IdCard, MonitorSmartphone, MapPin, Pencil, ShieldCheck,
  SlidersHorizontal, Trash2, TriangleAlert, UserRound, Lock, AtSign, type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { SecurityCard, useAccountDetails } from "@/components/account/AccountSections";
import PrivacySection from "@/components/account/PrivacySection";
import AppShell from "@/components/app/AppShell";
import { editProfileSection, openProfilePanel } from "@/components/app/profileEvents";
import { useMe } from "@/components/app/useMe";
import AccountDetailsTiles from "@/components/settings/AccountDetailsTiles";
import SettingsOverview from "@/components/settings/SettingsOverview";
import { SettingsCard, SettingsRow, SoonBadge, rowButton } from "@/components/settings/SettingsCard";
import { getStoredResume, type StoredResume } from "@/lib/api/profileSetup";
import { fetchCreditState, topUpRoute, type CreditState } from "@/lib/posts/credits";
import { usePrivacySettings } from "@/lib/profile/usePrivacySettings";

/**
 * Settings, built from the prototype's /settings screen ("Account Center"): a
 * breadcrumb, a sticky section list on the left, and on the right the account
 * banner with four at-a-glance tiles, then one white card per section, each with
 * a tinted icon tile and tinted rows.
 *
 * Account details, your public profile, privacy, password and the resume are
 * live (the same APIs as My profile). Notifications, signed-in devices, feed
 * controls, data export and deletion have no service behind them yet, so they
 * are listed as "Soon" and cannot be switched on, rather than pretending to save.
 */

const NAV: readonly {
  id: string;
  label: string;
  Icon: LucideIcon;
  state?: "soon" | "danger" | "link";
}[] = [
  { id: "account-details", label: "Account Details", Icon: IdCard },
  { id: "your-profile", label: "Your Profile", Icon: UserRound },
  { id: "privacy-visibility", label: "Privacy & Visibility", Icon: Lock },
  { id: "password-security", label: "Password & Security", Icon: ShieldCheck },
  { id: "resume-portfolio", label: "Resume & Portfolio", Icon: FileText },
  { id: "notifications-alerts", label: "Notifications", Icon: Bell, state: "soon" },
  { id: "active-sessions", label: "Active Sessions", Icon: MonitorSmartphone, state: "soon" },
  { id: "danger-zone", label: "Account Deletion", Icon: Trash2, state: "danger" },
];

const formatSize = (bytes: number) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

/** A labelled value in a small tinted tile (handle, location). */
function InfoTile({ Icon, label, children, hint }: { Icon: LucideIcon; label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="rounded-2xl bg-[#eff4ff] p-4">
      <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#565e74]">{label}</p>
      <p className="mt-2 flex items-center gap-2 rounded-xl bg-white px-3 py-2.5 text-[16px] font-semibold text-[#0b1c30]">
        <Icon className="h-4 w-4 shrink-0 text-[#3525cd]" strokeWidth={2} aria-hidden="true" />
        <span className="min-w-0 truncate">{children}</span>
      </p>
      {hint ? <p className="mt-2 text-[13px] text-[#565e74]">{hint}</p> : null}
    </div>
  );
}

export default function SettingsPage() {
  const { me } = useMe();
  const details = useAccountDetails();
  const privacy = usePrivacySettings();
  const [credit, setCredit] = useState<CreditState>({ status: "loading" });
  const [resume, setResume] = useState<StoredResume | null | undefined>(undefined);
  const [active, setActive] = useState<string>(NAV[0].id);

  useEffect(() => {
    let cancelled = false;
    fetchCreditState().then((s) => !cancelled && setCredit(s));
    getStoredResume()
      .then((f) => !cancelled && setResume(f))
      .catch(() => !cancelled && setResume(null));
    return () => {
      cancelled = true;
    };
  }, []);

  // Highlight the list entry for whichever section is in view.
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (visible) setActive(visible.target.id);
      },
      { rootMargin: "-120px 0px -60% 0px" },
    );
    NAV.forEach((item) => {
      const el = document.getElementById(item.id);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, []);

  const balance = credit.status === "ready" ? credit.summary.balance : null;
  const topUp = topUpRoute();
  const username = me?.username ?? "";
  const since = details?.createdAt ? new Date(details.createdAt) : null;

  return (
    <AppShell credits={balance}>
      <div className="mx-auto max-w-[1240px] px-4 py-6 sm:px-6">
        <h1 className="sr-only">Settings &amp; privacy</h1>

        {/* Breadcrumb, with what is true of the account */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Breadcrumb" className="text-[15px] font-medium text-[#565e74]">
            Settings <span aria-hidden="true" className="mx-1.5 text-[#b8bfd6]">/</span>
            <span className="font-bold text-[#3525cd]">My Account</span>
          </nav>
          <div className="flex flex-wrap items-center gap-2 text-[13px] font-semibold">
            {details?.emailVerified ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#e8f7ea] px-3 py-1.5 text-[#128807]">
                <ShieldCheck className="h-4 w-4" strokeWidth={2} aria-hidden="true" /> Email verified
              </span>
            ) : null}
            {since && !Number.isNaN(since.getTime()) ? (
              <span className="inline-flex items-center rounded-full bg-[#e5eeff] px-3 py-1.5 text-[#3a4a6b]">
                Member since {since.toLocaleDateString(undefined, { month: "short", year: "numeric" })}
              </span>
            ) : null}
          </div>
        </div>

        <div className="grid items-start gap-6 lg:grid-cols-[18.5rem_minmax(0,1fr)]">
          {/* ---------------------------------------------- left: Account Center */}
          <aside aria-label="Settings sections" className="space-y-4 lg:sticky lg:top-[96px]">
            <div className="rounded-3xl border border-[#dde5fa] bg-white p-5 shadow-card">
              <p className="font-heading text-xl font-bold text-[#0b1c30]">Account Center</p>
              <p className="mt-0.5 text-[13px] text-[#565e74]">Manage identity, privacy &amp; credentials</p>
              <nav aria-label="Settings" className="mt-4 space-y-1">
                {NAV.map((item) => {
                  const on = active === item.id;
                  const danger = item.state === "danger";
                  const className = `flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-[15px] font-semibold transition-colors ${
                    on
                      ? danger ? "bg-rose-50 text-rose-700" : "bg-[#e5eeff] text-[#3525cd]"
                      : danger ? "text-rose-600 hover:bg-rose-50" : item.state === "soon" ? "text-[#777587] hover:bg-[#f4f7ff]" : "text-[#2b3a55] hover:bg-[#f4f7ff]"
                  }`;
                  const body = (
                    <>
                      <span className="flex items-center gap-3">
                        <item.Icon className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
                        {item.label}
                      </span>
                      {item.state === "soon" ? <SoonBadge /> : null}
                      {item.id === "your-profile" ? <ExternalLink className="h-4 w-4 text-[#9aa3b8]" strokeWidth={1.8} aria-hidden="true" /> : null}
                      {item.id === "resume-portfolio" && resume ? <span className="text-[12px] font-bold text-[#128807]">1 File</span> : null}
                      {danger ? <TriangleAlert className="h-4 w-4" strokeWidth={2} aria-hidden="true" /> : null}
                      {on && !item.state && item.id !== "your-profile" && item.id !== "resume-portfolio" ? (
                        <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[#3525cd]" />
                      ) : null}
                    </>
                  );
                  // "Your Profile" opens the profile panel, as in the prototype; the others scroll to their card.
                  return item.id === "your-profile" ? (
                    <button key={item.id} type="button" onClick={openProfilePanel} className={`${className} cursor-pointer`}>
                      {body}
                    </button>
                  ) : (
                    <a
                      key={item.id}
                      href={`#${item.id}`}
                      onClick={() => setActive(item.id)}
                      aria-current={on ? "true" : undefined}
                      className={className}
                    >
                      {body}
                    </a>
                  );
                })}
              </nav>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-3xl border border-[#dde5fa] bg-white p-4 shadow-card">
              <div className="flex items-center gap-3">
                <span aria-hidden="true" className="flex h-11 w-11 items-center justify-center rounded-full bg-[#dfe3ff] text-[#3525cd]">
                  <Coins className="h-5 w-5" strokeWidth={1.8} />
                </span>
                <div>
                  <p className="text-[13px] font-medium text-[#565e74]">Credit balance</p>
                  <p className="text-[17px] font-bold text-[#0b1c30]">{balance === null ? "—" : `${balance} credit${balance === 1 ? "" : "s"}`}</p>
                </div>
              </div>
              {topUp ? (
                <Link href={topUp} className="rounded-full bg-[#dfe3ff] px-3.5 py-1.5 text-[13px] font-bold text-[#3525cd] hover:bg-[#d3d7ff]">Top-up</Link>
              ) : (
                <span className="text-[12px] font-medium text-[#777587]">Top up soon</span>
              )}
            </div>
          </aside>

          {/* ---------------------------------------------- right: the banner, the tiles and the cards */}
          <div className="min-w-0 space-y-6">
            <SettingsOverview me={me} details={details} privacy={privacy.values} balance={balance} />

            <SettingsCard
              id="account-details"
              Icon={IdCard}
              tile="bg-[#dfe3ff] text-[#3525cd]"
              title="Account details"
              text="Your name, email and mobile number. Changing the email or mobile is confirmed with a code."
            >
              <AccountDetailsTiles details={details} />
            </SettingsCard>

            <SettingsCard
              id="your-profile"
              Icon={UserRound}
              tile="bg-[#e3f5e6] text-[#128807]"
              title="Your public profile"
              text="How other members see you."
              action={
                <button type="button" onClick={() => editProfileSection("about")} className={`${rowButton} !bg-[#e5eeff] !ring-0`}>
                  Edit profile info <Pencil className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden="true" />
                </button>
              }
            >
              <div className="grid gap-3.5 sm:grid-cols-2">
                <InfoTile Icon={AtSign} label="Username" hint="Set when you first set up your profile.">
                  {username || "—"}
                </InfoTile>
                <InfoTile Icon={MapPin} label="Location">
                  {me?.location || "Not added yet"}
                </InfoTile>
              </div>
              <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#eff4ff] p-4">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#565e74]">Roles</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {me && (me.personas ?? []).length > 0 ? (
                      me.personas.map((persona, i) => (
                        <span key={persona} className={`rounded-full px-3.5 py-1.5 text-[13px] font-bold ${i === 0 ? "bg-[#4f46e5] text-white" : "bg-white text-[#2b3a55] ring-1 ring-[#dde5fa]"}`}>
                          {persona}
                        </span>
                      ))
                    ) : (
                      <span className="text-[13px] text-[#565e74]">No roles chosen yet.</span>
                    )}
                  </div>
                </div>
                <button type="button" onClick={openProfilePanel} className={rowButton}>
                  View my profile <ArrowUpRight className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                </button>
              </div>
            </SettingsCard>

            <SettingsCard
              id="privacy-visibility"
              Icon={Eye}
              tile="bg-[#ffeedb] text-[#b45f06]"
              title="Privacy & visibility"
              text="Control who can see your profile and whether your contact details stay hidden."
            >
              <div className="space-y-5">
                {privacy.loadError ? (
                  <p role="alert" className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
                    <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                    <span>
                      {privacy.loadError.message}{" "}
                      {privacy.loadError.status === 401 ? <Link href="/login" className="font-bold underline">Log in</Link> : null}
                    </span>
                  </p>
                ) : (
                  <PrivacySection values={privacy.values} onChange={privacy.change} error={privacy.fieldError} />
                )}
                {privacy.saveError ? (
                  <p role="alert" className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
                    <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" /> {privacy.saveError}
                  </p>
                ) : null}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  {privacy.justSaved ? (
                    <p role="status" className="text-[14px] font-semibold text-[#128807]">Saved.</p>
                  ) : (
                    <p className="text-[14px] font-medium text-[#565e74]">{privacy.changed ? "You have unsaved changes." : "Everything is saved."}</p>
                  )}
                  <button
                    type="button"
                    onClick={privacy.save}
                    disabled={privacy.saving || !privacy.changed}
                    className="inline-flex min-h-[44px] cursor-pointer items-center rounded-xl bg-[#FF9933] px-6 text-[15px] font-bold text-[#0F172A] shadow-sm transition-colors hover:bg-[#F59E0B] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {privacy.saving ? "Saving…" : "Save privacy changes"}
                  </button>
                </div>
              </div>
            </SettingsCard>

            <SecurityCard email={details?.email ?? null} />

            <SettingsCard
              id="resume-portfolio"
              Icon={FileText}
              tile="bg-[#ffe3e3] text-[#c62828]"
              title="Resume & portfolio"
              text="Powers your profile and the resume you can export."
              action={
                <button type="button" onClick={openProfilePanel} className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl bg-[#3525cd] px-5 text-[15px] font-bold text-white shadow-sm transition-colors hover:bg-[#2b1ea8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd]">
                  Manage in My profile
                </button>
              }
            >
              <div className="space-y-3">
                <SettingsRow
                  Icon={FileText}
                  title={resume ? resume.fileName : "No resume uploaded yet"}
                  text={
                    resume
                      ? `${formatSize(resume.sizeBytes)} · uploaded ${new Date(resume.uploadedAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}`
                      : "Upload one in My profile and its details fill the empty parts of your profile."
                  }
                />
                {me && (me.linkedin || me.portfolio) ? (
                  <div className="flex flex-wrap gap-3">
                    {me.linkedin ? (
                      <a href={me.linkedin} target="_blank" rel="noopener noreferrer" className={rowButton}>LinkedIn <ArrowUpRight className="h-4 w-4" strokeWidth={2} aria-hidden="true" /></a>
                    ) : null}
                    {me.portfolio ? (
                      <a href={me.portfolio} target="_blank" rel="noopener noreferrer" className={rowButton}>Portfolio <ArrowUpRight className="h-4 w-4" strokeWidth={2} aria-hidden="true" /></a>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </SettingsCard>

            <SettingsCard
              id="notifications-alerts"
              Icon={SlidersHorizontal}
              tile="bg-[#dce9ff] text-[#2b4a7d]"
              title="Notifications & advanced controls"
              text="Features on the way. None of these can be switched on yet."
            >
              <div className="divide-y divide-[#e6ecfb]">
                {[
                  { id: undefined, Icon: Bell, title: "Instant push & in-app notifications", text: "Alerts for replies, endorsements and deadlines." },
                  { id: "active-sessions", Icon: MonitorSmartphone, title: "Active sessions & remote sign-out", text: "See where you are signed in and end old sessions." },
                  { id: undefined, Icon: SlidersHorizontal, title: "Feed & curation controls", text: "Hide expired posts and choose what your feed shows." },
                  { id: undefined, Icon: Download, title: "Export all my data", text: "A download of your profile, posts and credit history." },
                ].map((row) => (
                  <div key={row.title} id={row.id} className="flex scroll-mt-28 items-center justify-between gap-4 py-3.5 first:pt-0">
                    <div className="flex min-w-0 items-start gap-3.5">
                      <row.Icon className="mt-0.5 h-5 w-5 shrink-0 text-[#565e74]" strokeWidth={1.8} aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="text-[15px] font-semibold text-[#0b1c30]">{row.title}</p>
                        <p className="text-[13px] text-[#565e74]">{row.text}</p>
                      </div>
                    </div>
                    <SoonBadge />
                  </div>
                ))}
              </div>

              <div id="danger-zone" className="mt-4 flex scroll-mt-28 flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#fff3f2] px-4 py-4">
                <div className="min-w-0">
                  <p className="text-[15px] font-bold text-[#b3261e]">Delete account</p>
                  <p className="text-[13px] text-[#565e74]">Permanently remove your account and its data. Not available yet; to ask for deletion now, contact support.</p>
                </div>
                <button type="button" disabled className="inline-flex min-h-[40px] shrink-0 cursor-not-allowed items-center rounded-xl bg-white px-4 text-sm font-bold text-[#b3261e] opacity-70 ring-1 ring-[#f5c6c2]">
                  Request deletion
                </button>
              </div>
            </SettingsCard>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
