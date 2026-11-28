"use client";

import {
  ArrowUpRight, Bell, Coins, Download, Eye, FileText, IdCard, LifeBuoy, Mail, MessageSquare, MonitorSmartphone,
  ScrollText, ShieldCheck, SlidersHorizontal, Trash2, TriangleAlert, Lock, type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { SecurityCard, useAccountDetailsState } from "@/features/identity/components/account/AccountSections";
import PrivacySection from "@/features/identity/components/account/PrivacySection";
import AppShell from "@/shared/layout/AppShell";
import { SettingsSkeleton } from "@/shared/layout/PageSkeletons";
import { SkeletonRegion } from "@/shared/ui/Skeleton";
import { openProfilePanel } from "@/features/profile/components/profileEvents";
import { useMe } from "@/shared/session/useMe";
import AccountDetailsTiles from "@/features/identity/components/settings/AccountDetailsTiles";
import DeleteAccountCard from "@/features/identity/components/settings/DeleteAccountCard";
import EmailsCard from "@/features/identity/components/settings/EmailsCard";
import NotificationPreferencesCard from "@/features/notification/components/NotificationPreferencesCard";
import MessagingPreferencesCard from "@/features/messaging/components/MessagingPreferencesCard";
import SettingsOverview from "@/features/identity/components/settings/SettingsOverview";
import { formatDate, formatSize } from "@/features/identity/components/settings/format";
import PreferencesCard from "@/features/identity/components/settings/PreferencesCard";
import { securityChecks } from "@/features/identity/components/settings/securityChecks";
import { SettingsCard, SettingsRow, SoonBadge, rowButton } from "@/features/identity/components/settings/SettingsCard";
import { SessionsCard } from "@/features/identity/components/settings/SessionsCard";
import { getStoredResume, type StoredResume } from "@/features/profile/api/profileSetup";
import { displayMessage } from "@shared/api/user-message";
import { safeHttpUrl } from "@shared/validation/auth";
import { fetchCreditState, topUpRoute, type CreditState } from "@/features/wallet/credits";
import { usePrivacySettings } from "@/features/profile/usePrivacySettings";

/**
 * Settings, built from the prototype's /settings screen ("Account Center"): a
 * breadcrumb, a sticky section list on the left, and on the right the account
 * banner with four at-a-glance tiles, then one white card per section, each with
 * a tinted icon tile and tinted rows.
 *
 * Account details, your public profile, privacy, password and the resume are
 * live (the same APIs as My profile), and so are notifications, active sessions
 * and account deletion. Feed controls and data export have no service behind
 * them yet, so they are listed as "Soon" and cannot be switched on.
 */

const NAV: readonly {
  id: string;
  label: string;
  Icon: LucideIcon;
  state?: "soon" | "danger" | "link";
}[] = [
  { id: "account-details", label: "Account Details", Icon: IdCard },
  { id: "emails", label: "Emails", Icon: Mail },
  { id: "privacy-visibility", label: "Privacy & Visibility", Icon: Lock },
  { id: "message", label: "Message", Icon: MessageSquare },
  { id: "password-security", label: "Password & Security", Icon: ShieldCheck },
  { id: "resume-portfolio", label: "Resume & Portfolio", Icon: FileText },
  { id: "preferences", label: "Preferences", Icon: SlidersHorizontal },
  { id: "help-legal", label: "Help & Legal", Icon: LifeBuoy },
  { id: "notifications-alerts", label: "Notifications", Icon: Bell },
  { id: "active-sessions", label: "Active Sessions", Icon: MonitorSmartphone },
  { id: "danger-zone", label: "Account Deletion", Icon: Trash2, state: "danger" },
];

/** A red-tinted message with a warning icon; one look for every error on this page. */
function Alert({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

export default function SettingsPage() {
  const { me } = useMe();
  const { details, loaded: detailsLoaded } = useAccountDetailsState();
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
    // The sections exist only once the skeleton has made way for them.
  }, [detailsLoaded]);

  const balance = credit.status === "ready" ? credit.summary.balance : null;
  const topUp = topUpRoute();

  // Until the account has answered, the page is its skeleton: the tiles, banner and cards all read from it.
  if (!detailsLoaded) {
    return (
      <AppShell credits={balance}>
        <div className="mx-auto max-w-[1240px] px-4 py-6 sm:px-6">
          <h1 className="sr-only">Settings &amp; privacy</h1>
          <div aria-hidden="true" className="mb-5 h-[22px]" />
          <SettingsSkeleton />
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell credits={balance}>
      <div className="mx-auto max-w-[1240px] px-4 py-6 sm:px-6">
        <h1 className="sr-only">Settings &amp; privacy</h1>

        <nav aria-label="Breadcrumb" className="mb-5 text-[15px] font-medium text-muted">
          Settings <span aria-hidden="true" className="mx-1.5 text-[#b8bfd6]">/</span>
          <span className="font-bold text-primary">My Account</span>
        </nav>

        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[18.5rem_minmax(0,1fr)]">
          {/* ---------------------------------------------- left: Account Center */}
          <aside aria-label="Settings sections" className="min-w-0 space-y-4 lg:sticky lg:top-[96px]">
            <div className="rounded-3xl border border-line bg-white p-2 shadow-card lg:p-5">
              <p className="hidden font-heading text-xl font-bold text-ink lg:block">Account Center</p>
              <p className="mt-0.5 hidden text-[13px] text-muted lg:block">Manage identity, privacy &amp; credentials</p>
              <nav aria-label="Settings" className="no-scrollbar flex gap-1.5 overflow-x-auto snap-x [mask-image:linear-gradient(to_right,#000_calc(100%-2.5rem),transparent)] lg:snap-none lg:[mask-image:none] lg:mt-4 lg:block lg:space-y-1 lg:overflow-visible">
                {NAV.map((item) => {
                  const on = active === item.id;
                  const danger = item.state === "danger";
                  const className = `flex shrink-0 snap-start items-center justify-between gap-2 whitespace-nowrap rounded-xl px-3 py-2.5 text-left text-[15px] lg:w-full font-semibold transition-colors ${
                    on
                      ? danger ? "bg-rose-50 text-rose-700" : "bg-[#e5eeff] text-primary"
                      : danger ? "text-rose-600 hover:bg-rose-50" : item.state === "soon" ? "text-muted hover:bg-[#f4f7ff]" : "text-[#2b3a55] hover:bg-[#f4f7ff]"
                  }`;
                  const body = (
                    <>
                      <span className="flex items-center gap-3">
                        <item.Icon className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
                        {item.label}
                      </span>
                      {item.state === "soon" ? <SoonBadge /> : null}
                      {item.id === "resume-portfolio" && resume ? <span className="text-[12px] font-bold text-[#128807]">1 File</span> : null}
                      {danger ? <TriangleAlert className="h-4 w-4" strokeWidth={2} aria-hidden="true" /> : null}
                      {on && !item.state && item.id !== "resume-portfolio" ? (
                        <span aria-hidden="true" className="h-2 w-2 rounded-full bg-primary" />
                      ) : null}
                    </>
                  );
                  return (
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

            <div className="flex items-center justify-between gap-3 rounded-3xl border border-line bg-white p-4 shadow-card">
              <div className="flex items-center gap-3">
                <span aria-hidden="true" className="flex h-11 w-11 items-center justify-center rounded-full bg-[#dfe3ff] text-primary">
                  <Coins className="h-5 w-5" strokeWidth={1.8} />
                </span>
                <div>
                  <p className="text-[13px] font-medium text-muted">Credit balance</p>
                  <p className="font-heading text-[17px] font-bold text-ink">{balance === null ? "—" : `${balance} credit${balance === 1 ? "" : "s"}`}</p>
                </div>
              </div>
              {topUp ? (
                <Link href={topUp} className="rounded-full bg-[#dfe3ff] px-3.5 py-1.5 text-[13px] font-bold text-primary hover:bg-[#d3d7ff]">Top-up</Link>
              ) : (
                <span className="text-[12px] font-medium text-muted">Top up soon</span>
              )}
            </div>
          </aside>

          {/* ---------------------------------------------- right: the banner, the tiles and the cards */}
          <div className="min-w-0 space-y-6">
            <SettingsOverview me={me} details={details} privacy={privacy.saved} />

            <SettingsCard
              id="account-details"
              Icon={IdCard}
              tile="bg-[#dfe3ff] text-primary"
              title="Account details"
              text="Your name, email and mobile number. Changing the email or mobile is confirmed with a code."
            >
              <AccountDetailsTiles details={details} />
            </SettingsCard>

            <SettingsCard
              id="emails"
              Icon={Mail}
              tile="bg-[#dcf5e3] text-[#128807]"
              title="Emails"
              text="Your sign-in email and any others you add. Verify an institution or work email to get the verified ✓ badge."
            >
              <EmailsCard />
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
                  <Alert>
                    {displayMessage(privacy.loadError)}{" "}
                    {privacy.loadError.status === 401 ? <Link href="/login" className="font-bold underline">Log in</Link> : null}
                  </Alert>
                ) : privacy.saved === null ? (
                  <SkeletonRegion label="Loading your privacy settings…" testId="privacy-skeleton">
                    <div className="space-y-3">
                      {[0, 1, 2, 3].map((i) => (
                        <div key={i} className="flex h-14 items-center justify-between gap-3 rounded-2xl bg-primary-soft px-4">
                          <div className="h-3.5 w-2/5 rounded bg-white" />
                          <div className="h-6 w-11 rounded-full bg-white" />
                        </div>
                      ))}
                    </div>
                  </SkeletonRegion>
                ) : (
                  <>
                    <PrivacySection values={privacy.values} onChange={privacy.change} error={privacy.fieldError} />
                    {privacy.saveError ? <Alert>{privacy.saveError}</Alert> : null}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      {privacy.justSaved ? (
                        <p role="status" className="text-[14px] font-semibold text-[#128807]">Saved.</p>
                      ) : (
                        <p className="text-[14px] font-medium text-muted">{privacy.changed ? "You have unsaved changes." : "Everything is saved."}</p>
                      )}
                      <button
                        type="button"
                        onClick={privacy.save}
                        disabled={privacy.saving || !privacy.changed}
                        className="inline-flex min-h-[44px] cursor-pointer items-center rounded-xl bg-[#FF9933] px-6 text-[15px] font-bold text-[#0F172A] shadow-sm transition-colors hover:bg-[#F59E0B] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {privacy.saving ? "Saving…" : "Save privacy changes"}
                      </button>
                    </div>
                  </>
                )}
              </div>
            </SettingsCard>

            <SecurityCard email={details?.email ?? null} checks={securityChecks(details, privacy.saved)} hasPassword={details?.hasPassword ?? true} />

            <SettingsCard
              id="resume-portfolio"
              Icon={FileText}
              tile="bg-[#ffe3e3] text-[#c62828]"
              title="Resume & portfolio"
              text="Powers your profile and the resume you can export."
              action={
                <button type="button" onClick={openProfilePanel} className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl bg-primary px-5 text-[15px] font-bold text-white shadow-sm transition-colors hover:bg-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
                  Manage in My profile
                </button>
              }
            >
              <div className="space-y-3">
                <SettingsRow
                  Icon={FileText}
                  title={resume === undefined ? "Checking for your resume…" : resume ? resume.fileName : "No resume uploaded yet"}
                  text={
                    resume === undefined
                      ? "One moment."
                      : resume
                        ? [formatSize(resume.sizeBytes), formatDate(resume.uploadedAt) && `uploaded ${formatDate(resume.uploadedAt)}`].filter(Boolean).join(" · ")
                        : "Upload one in My profile and its details fill the empty parts of your profile."
                  }
                />
                {me && (safeHttpUrl(me.linkedin) || safeHttpUrl(me.portfolio)) ? (
                  <div className="flex flex-wrap gap-3">
                    {safeHttpUrl(me.linkedin) ? (
                      <a href={safeHttpUrl(me.linkedin)!} target="_blank" rel="noopener noreferrer" className={rowButton}>LinkedIn <ArrowUpRight className="h-4 w-4" strokeWidth={2} aria-hidden="true" /></a>
                    ) : null}
                    {safeHttpUrl(me.portfolio) ? (
                      <a href={safeHttpUrl(me.portfolio)!} target="_blank" rel="noopener noreferrer" className={rowButton}>Portfolio <ArrowUpRight className="h-4 w-4" strokeWidth={2} aria-hidden="true" /></a>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </SettingsCard>

            <PreferencesCard />

            <MessagingPreferencesCard />

            <SettingsCard
              id="help-legal"
              Icon={LifeBuoy}
              tile="bg-[#fef3c7] text-[#b45309]"
              title="Help & legal"
              text="The rules and promises behind your account."
            >
              <div className="space-y-3">
                <SettingsRow
                  Icon={ScrollText}
                  title="Terms of service"
                  text="What you can expect from I2HUB and what we expect from you."
                  action={<Link href="/terms?from=settings" className={rowButton}>Read <ArrowUpRight className="h-4 w-4" strokeWidth={2} aria-hidden="true" /></Link>}
                />
                <SettingsRow
                  Icon={ShieldCheck}
                  title="Privacy policy"
                  text="What we collect, why, and how long we keep it."
                  action={<Link href="/privacy?from=settings" className={rowButton}>Read <ArrowUpRight className="h-4 w-4" strokeWidth={2} aria-hidden="true" /></Link>}
                />
              </div>
            </SettingsCard>

            <SettingsCard
              id="notifications-alerts"
              Icon={Bell}
              tile="bg-[#dce9ff] text-[#2b4a7d]"
              title="Notifications"
              text="What reaches your notifications and your email, including your custom alerts."
            >
              <NotificationPreferencesCard />
            </SettingsCard>

            <SettingsCard
              id="active-sessions"
              Icon={MonitorSmartphone}
              tile="bg-[#e8f0ff] text-[#2b4a7d]"
              title="Active sessions"
              text="Devices signed in to your account."
            >
              <SessionsCard />
            </SettingsCard>

            <SettingsCard
              id="account-data"
              Icon={Download}
              tile="bg-[#e8f0ff] text-[#2b4a7d]"
              title="Your data"
              text="What your feed shows, and a copy of your data."
            >
              <div className="divide-y divide-[#e6ecfb]">
                {[
                  { id: undefined, Icon: SlidersHorizontal, title: "Feed & curation controls", text: "Hide expired posts and choose what your feed shows." },
                  { id: undefined, Icon: Download, title: "Export all my data", text: "A download of your profile, posts and credit history." },
                ].map((row) => (
                  <div key={row.title} id={row.id} className="flex scroll-mt-28 items-center justify-between gap-4 py-3.5 first:pt-0">
                    <div className="flex min-w-0 items-start gap-3.5">
                      <row.Icon className="mt-0.5 h-5 w-5 shrink-0 text-muted" strokeWidth={1.8} aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="text-[15px] font-semibold text-ink">{row.title}</p>
                        <p className="text-[13px] text-muted">{row.text}</p>
                      </div>
                    </div>
                    <SoonBadge />
                  </div>
                ))}
              </div>

            </SettingsCard>

            <SettingsCard
              id="danger-zone"
              Icon={Trash2}
              tile="bg-[#ffe9e6] text-danger"
              title="Account deletion"
              text="Permanently remove your account."
            >
              <DeleteAccountCard />
            </SettingsCard>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
