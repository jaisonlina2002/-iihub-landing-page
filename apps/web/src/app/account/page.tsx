"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import {
  ACCOUNT_TYPES,
  AccountDetailsCard,
  ResumeCard,
  SecurityCard,
  SectionTitle,
  card,
  useAccountDetails,
} from "@/components/account/AccountSections";
import AppShell from "@/components/app/AppShell";
import Avatar from "@/components/app/Avatar";
import Glyph from "@/components/app/Glyph";
import IconButton from "@/components/app/IconButton";
import { ICON } from "@/components/app/icons";
import { editProfileSection, openProfilePanel } from "@/components/app/profileEvents";
import { useMe } from "@/components/app/useMe";
import NameEditor from "@/components/account/NameEditor";
import { fetchCreditState, topUpRoute, type CreditState } from "@/lib/posts/credits";
import { usePrivacySettings } from "@/lib/profile/usePrivacySettings";

/**
 * My account: who the account belongs to and how it is looked after. The left
 * column is the person (photo, name, type, shortcuts, credits); the right holds
 * the account details, a read-only summary of privacy, the password, and the
 * stored resume. Changing privacy happens in Settings, and changing what the
 * profile says happens in the profile editor, so neither is repeated here.
 */

function Shell({ children }: { children: ReactNode }) {
  return (
    <AppShell>
      <div className="mx-auto max-w-2xl px-4 py-8">{children}</div>
    </AppShell>
  );
}

export default function AccountPage() {
  const privacy = usePrivacySettings();
  // Declared after the privacy request so that one is always the first to go out.
  const details = useAccountDetails();
  const { me } = useMe();
  const [credit, setCredit] = useState<CreditState>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    fetchCreditState().then((s) => !cancelled && setCredit(s));
    return () => {
      cancelled = true;
    };
  }, []);

  if (privacy.loadError) {
    return (
      <Shell>
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <p role="alert" className="text-sm font-medium text-rose-700">
            {privacy.loadError.message}
          </p>
          {privacy.loadError.status === 401 ? (
            <Link href="/login" className="inline-block rounded-xl bg-brand-navy px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-ink">
              Log in
            </Link>
          ) : null}
        </section>
      </Shell>
    );
  }

  if (!privacy.saved) {
    return (
      <Shell>
        <p className="text-center text-sm text-slate-500">Loading…</p>
      </Shell>
    );
  }

  const balance = credit.status === "ready" ? credit.summary.balance : null;
  const topUp = topUpRoute();
  const username = me?.username ?? "";
  const displayName = details?.fullName || (username ? `@${username}` : "Your account");
  const { visibility, visibilityAudience, visibilityPeople, hideContactInfo } = privacy.saved;
  const shownTo =
    visibility === "Custom"
      ? [...visibilityAudience, ...visibilityPeople.map((p) => `@${p}`)].join(", ")
      : visibility === "Private"
        ? "Only you"
        : "Everyone on the platform";

  return (
    <AppShell credits={balance}>
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <div className="grid items-start gap-6 lg:grid-cols-12">
          {/* ---------------------------------------------- left */}
          <aside aria-label="You" className="space-y-4 lg:sticky lg:top-[132px] lg:col-span-4 xl:col-span-3">
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="h-20 bg-gradient-to-r from-indigo-500 via-[#0D9488] to-emerald-500" aria-hidden="true" />
              <div className="px-5 pb-5">
                <Avatar src={me?.avatarUrl} name={username} size={72} className="-mt-9 border-2 border-white shadow-md" />
                <NameEditor
                  fullName={details?.fullName ?? ""}
                  fallback={displayName}
                  badge={details?.emailVerified ? <Glyph d={ICON.check} className="h-4 w-4 shrink-0 text-emerald-600" /> : null}
                />
                {username ? <p className="text-xs text-slate-500">@{username}</p> : null}
                <div className="mt-3 flex items-center gap-2">
                  {details?.accountType ? (
                    <span
                      title={ACCOUNT_TYPES[details.accountType] ?? details.accountType}
                      role="img"
                      aria-label={ACCOUNT_TYPES[details.accountType] ?? details.accountType}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-indigo-50 text-indigo-700"
                    >
                      <Glyph d={details.accountType === "individual" ? ICON.user : ICON.badge} className="h-4 w-4" />
                    </span>
                  ) : null}
                  {details?.emailVerified ? (
                    <span title="Verified user" role="img" aria-label="Verified user" className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
                      <Glyph d={ICON.shield} className="h-4 w-4" />
                    </span>
                  ) : null}
                  <span className="ml-auto flex gap-2">
                    <IconButton icon={ICON.edit} label="Edit profile" tone="primary" onClick={() => editProfileSection("about")} />
                    <IconButton icon={ICON.eye} label="View profile" onClick={openProfilePanel} />
                  </span>
                </div>
              </div>
            </div>

            <nav aria-label="Account shortcuts" className="flex gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
              <IconButton href="/settings" icon={ICON.sliders} label="Settings & privacy" size="md" />
              <IconButton href="/create" icon={ICON.plus} label="Create a post" size="md" tone="warn" />
            </nav>

            <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center gap-3">
                <span title="Credit balance" role="img" aria-label="Credit balance" className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-[#FF9933]">
                  <Glyph d={ICON.coins} className="h-5 w-5" />
                </span>
                <p className="text-xl font-extrabold text-[#0F172A]" aria-label={balance === null ? "Credit balance unknown" : `${balance} credit${balance === 1 ? "" : "s"}`}>
                  {balance === null ? "—" : balance}
                </p>
              </div>
              {topUp ? (
                <IconButton href={topUp} icon={ICON.plus} label="Top up credits" tone="warn" size="md" />
              ) : (
                <span title="Top up is coming soon" role="img" aria-label="Top up is coming soon" className="flex h-10 w-10 items-center justify-center rounded-xl border border-dashed border-slate-300 text-slate-400">
                  <Glyph d={ICON.clock} className="h-5 w-5" />
                </span>
              )}
            </div>
          </aside>

          {/* ---------------------------------------------- right */}
          <div className="min-w-0 space-y-5 lg:col-span-8 xl:col-span-9">
            <header className="relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-r from-[#0F172A] to-[#1E1B4B] p-6 text-white shadow-sm">
              <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full bg-[radial-gradient(closest-side,rgba(255,153,51,0.35),transparent)]" />
              <h1 className="relative flex items-center gap-3 text-2xl font-extrabold tracking-tight">
                <Glyph d={ICON.user} className="h-6 w-6 text-[#FFB866]" /> My account
              </h1>
            </header>

            <AccountDetailsCard details={details} username={username} />

            <section aria-labelledby="privacy-heading" className={card}>
              <SectionTitle
                id="privacy-heading"
                icon={ICON.eye}
                tile="bg-amber-50 text-amber-600"
                title="Privacy"
                text="Who can see your profile right now. Change it in Settings."
              >
                <IconButton href="/settings#privacy-visibility" icon={ICON.sliders} label="Change in Settings" />
              </SectionTitle>
              <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3">
                  <span title="Profile visibility" aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-slate-500 ring-1 ring-slate-200">
                    <Glyph d={ICON.globe} className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <dt className="sr-only">Profile visibility</dt>
                    <dd className="text-sm font-semibold text-slate-800">{visibility}</dd>
                    <dd className="truncate text-xs text-slate-500">{shownTo}</dd>
                  </div>
                </div>
                <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3">
                  <span title="Email and mobile" aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-slate-500 ring-1 ring-slate-200">
                    <Glyph d={hideContactInfo ? ICON.lock : ICON.eye} className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <dt className="sr-only">Email and mobile</dt>
                    <dd className="text-sm font-semibold text-slate-800">{hideContactInfo ? "Hidden from your profile" : "Shown on your profile"}</dd>
                  </div>
                </div>
              </dl>
            </section>

            <SecurityCard email={details?.email ?? null} />
            <ResumeCard />
          </div>
        </div>
      </div>
    </AppShell>
  );
}
